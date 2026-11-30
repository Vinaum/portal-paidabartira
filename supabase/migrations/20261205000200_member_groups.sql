-- Grupos de integrantes, com Fórum e Caixinha fechados ao grupo.
--
-- Regras (decididas em 29/11/2026)
--   * qualquer integrante ativo cria um grupo e vira responsável por ele;
--   * só os responsáveis adicionam, removem e promovem pessoas; qualquer um sai
--     quando quiser; o grupo sempre tem ao menos um responsável;
--   * quem não participa não vê o grupo. A administração (`members.manage`) vê
--     nome e participantes, para resolver problemas, mas não o conteúdo;
--   * cada grupo ganha uma categoria própria no Fórum, visível e moderada só
--     pelo grupo (os responsáveis moderam);
--   * caixinhas do grupo (`visibility = 'group'`) aparecem só para o grupo e são
--     configuradas pelos responsáveis; nem o financeiro geral as vê.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table public.member_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 60),
  description text check (char_length(description) <= 300),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.member_groups enable row level security;
create trigger member_groups_touch before update on public.member_groups
  for each row execute function private.touch_updated_at();

create table public.member_group_members (
  group_id uuid not null references public.member_groups (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  is_manager boolean not null default false,
  added_by uuid references public.members (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index member_group_members_member_idx on public.member_group_members (member_id);
alter table public.member_group_members enable row level security;

-- ---------------------------------------------------------------------------
-- Checagens (sem passar pela RLS, para não haver recursão entre políticas)
-- ---------------------------------------------------------------------------
create function private.is_group_member(p_group_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.member_group_members g
    join public.members m on m.id = g.member_id
    where g.group_id = p_group_id and g.member_id = (select auth.uid()) and m.status = 'active'
  )
$$;

create function private.is_group_manager(p_group_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.member_group_members g
    join public.members m on m.id = g.member_id
    where g.group_id = p_group_id and g.member_id = (select auth.uid()) and g.is_manager and m.status = 'active'
  )
$$;

revoke execute on function private.is_group_member(uuid), private.is_group_manager(uuid) from public, anon;
grant execute on function private.is_group_member(uuid), private.is_group_manager(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Leitura e edição
-- ---------------------------------------------------------------------------
grant select on public.member_groups, public.member_group_members to authenticated;
grant update (name, description) on public.member_groups to authenticated;

create policy member_groups_select on public.member_groups
  for select to authenticated
  using ((select private.is_active_member())
         and ((select private.is_group_member(id)) or (select private.has_permission('members.manage'))));
create policy member_groups_update on public.member_groups
  for update to authenticated
  using ((select private.is_group_manager(id)))
  with check ((select private.is_group_manager(id)));

create policy member_group_members_select on public.member_group_members
  for select to authenticated
  using ((select private.is_active_member())
         and ((select private.is_group_member(group_id)) or (select private.has_permission('members.manage'))));

create function private.audit_member_group() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), lower(tg_op), 'member_groups', new.id::text, '{}'::jsonb);
  return new;
end;
$$;
create trigger member_groups_audit after update on public.member_groups
  for each row execute function private.audit_member_group();

-- ---------------------------------------------------------------------------
-- Fórum do grupo: uma categoria por grupo
-- ---------------------------------------------------------------------------
alter table public.forum_categories
  add column group_id uuid unique references public.member_groups (id) on delete cascade;
-- Nomes repetidos só são proibidos entre as categorias gerais.
alter table public.forum_categories drop constraint forum_categories_name_key;
create unique index forum_categories_general_name on public.forum_categories (name) where group_id is null;

create function private.can_see_forum_category(p_category_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case when c.group_id is null then true else private.is_group_member(c.group_id) end
    from public.forum_categories c where c.id = p_category_id
  ), false)
$$;

create function private.can_moderate_category(p_category_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case when c.group_id is null then private.has_permission('forum.moderate')
                else private.is_group_manager(c.group_id) end
    from public.forum_categories c where c.id = p_category_id
  ), false)
$$;

create function private.can_moderate_topic(p_topic_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.can_moderate_category((select category_id from public.forum_topics where id = p_topic_id))
$$;

revoke execute on function
  private.can_see_forum_category(uuid), private.can_moderate_category(uuid), private.can_moderate_topic(uuid)
  from public, anon;
grant execute on function
  private.can_see_forum_category(uuid), private.can_moderate_category(uuid), private.can_moderate_topic(uuid)
  to authenticated, service_role;

-- A tela pergunta se a pessoa modera este tópico (moderação geral ou do grupo).
create function public.forum_can_moderate(p_topic_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select private.is_active_member() and private.can_moderate_topic(p_topic_id) $$;
revoke execute on function public.forum_can_moderate(uuid) from public, anon;
grant execute on function public.forum_can_moderate(uuid) to authenticated;

drop policy forum_categories_select on public.forum_categories;
drop policy forum_categories_update on public.forum_categories;
create policy forum_categories_select on public.forum_categories
  for select to authenticated
  using (
    (select private.is_active_member())
    and (
      (group_id is null and (is_active or (select private.has_permission('forum.manage'))))
      or (group_id is not null and (select private.is_group_member(group_id)))
    )
  );
-- Categoria de grupo acompanha o grupo; a administração do fórum não a edita.
create policy forum_categories_update on public.forum_categories
  for update to authenticated
  using ((select private.has_permission('forum.manage')) and group_id is null)
  with check ((select private.has_permission('forum.manage')) and group_id is null);

drop policy forum_topics_select on public.forum_topics;
drop policy forum_topics_delete on public.forum_topics;
create policy forum_topics_select on public.forum_topics
  for select to authenticated
  using (
    (select private.is_active_member())
    and (select private.can_see_forum_category(category_id))
    and (not is_hidden or author_id = (select auth.uid()) or (select private.can_moderate_category(category_id)))
  );
create policy forum_topics_delete on public.forum_topics
  for delete to authenticated
  using (
    (select private.can_see_forum_category(category_id))
    and (
      (select private.can_moderate_category(category_id))
      or (
        author_id = (select auth.uid())
        and (select private.is_active_member())
        and not private.forum_topic_has_other_authors(id)
      )
    )
  );

drop policy forum_posts_select on public.forum_posts;
drop policy forum_posts_insert on public.forum_posts;
drop policy forum_posts_delete on public.forum_posts;
create policy forum_posts_select on public.forum_posts
  for select to authenticated
  using (
    exists (select 1 from public.forum_topics t where t.id = topic_id)
    and (not is_hidden or author_id = (select auth.uid()) or (select private.can_moderate_topic(topic_id)))
  );
create policy forum_posts_insert on public.forum_posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.is_active_member())
    and exists (
      select 1 from public.forum_topics t
      where t.id = topic_id and not t.is_hidden
        and (not t.is_locked or (select private.can_moderate_category(t.category_id)))
    )
  );
create policy forum_posts_delete on public.forum_posts
  for delete to authenticated
  using (
    not is_opening
    and exists (select 1 from public.forum_topics t where t.id = topic_id)
    and (
      (author_id = (select auth.uid()) and (select private.is_active_member()))
      or (select private.can_moderate_topic(topic_id))
    )
  );

-- O nome da categoria acompanha o do grupo.
create function private.member_group_sync_category() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name or new.description is distinct from old.description then
    update public.forum_categories
       set name = new.name, description = left(coalesce(new.description, ''), 300)
     where group_id = new.id;
  end if;
  return new;
end;
$$;
create trigger member_groups_sync_category after update on public.member_groups
  for each row execute function private.member_group_sync_category();

-- ---------------------------------------------------------------------------
-- Caixinha do grupo
-- ---------------------------------------------------------------------------
alter table public.funds
  add column group_id uuid references public.member_groups (id) on delete restrict,
  add constraint funds_group_visibility check ((visibility = 'group') = (group_id is not null));
create index funds_group_idx on public.funds (group_id) where group_id is not null;

-- Quem configura a caixinha (nome, PIX, responsáveis, exclusão): o financeiro
-- geral nas caixinhas comuns; os responsáveis do grupo nas caixinhas do grupo.
create function private.can_configure_fund(p_fund_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case when f.group_id is null then private.has_permission('finance.write')
                else private.is_group_manager(f.group_id) end
    from public.funds f where f.id = p_fund_id
  ), false)
$$;

-- Quem lança: quem configura, ou o responsável designado (que, numa caixinha de
-- grupo, precisa continuar no grupo).
create or replace function private.can_manage_fund(p_fund_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.can_configure_fund(p_fund_id)
    or exists (
      select 1
      from public.fund_managers fm
      join public.members m on m.id = fm.member_id
      join public.funds f on f.id = fm.fund_id
      where fm.fund_id = p_fund_id
        and fm.member_id = (select auth.uid())
        and m.status = 'active'
        and (f.group_id is null or private.is_group_member(f.group_id))
    )
$$;

create function private.can_view_fund(p_fund_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_active_member() and coalesce((
    select case when f.group_id is null then true else private.is_group_member(f.group_id) end
    from public.funds f where f.id = p_fund_id
  ), false)
$$;

revoke execute on function private.can_configure_fund(uuid), private.can_view_fund(uuid) from public, anon;
grant execute on function private.can_configure_fund(uuid), private.can_view_fund(uuid) to authenticated, service_role;

drop policy funds_update on public.funds;
create policy funds_update on public.funds
  for update to authenticated
  using ((select private.can_configure_fund(id)))
  with check ((select private.can_configure_fund(id)));

create policy fund_managers_select_group on public.fund_managers
  for select to authenticated
  using ((select private.can_configure_fund(fund_id)));

drop function public.fund_overview();
create function public.fund_overview()
returns table (
  id uuid,
  name text,
  description text,
  goal_cents bigint,
  visibility public.fund_visibility,
  is_active boolean,
  pix_key text,
  pix_holder text,
  pix_instructions text,
  raised_cents bigint,
  spent_cents bigint,
  balance_cents bigint,
  group_id uuid,
  group_name text
)
language sql stable security definer
set search_path = ''
as $$
  with caller as (select (select private.is_active_member()) as is_member),
  totals as (
    select
      l.fund_id,
      coalesce(sum(l.amount_cents * case when l.reverses_id is null then 1 else -1 end)
               filter (where l.kind = 'income'), 0) as raised,
      coalesce(sum(l.amount_cents * case when l.reverses_id is null then 1 else -1 end)
               filter (where l.kind = 'expense'), 0) as spent
    from public.ledger_entries l
    group by l.fund_id
  )
  select
    f.id, f.name, f.description, f.goal_cents, f.visibility, f.is_active,
    case when f.is_active then f.pix_key end,
    case when f.is_active then f.pix_holder end,
    case when f.is_active then f.pix_instructions end,
    coalesce(t.raised, 0)::bigint,
    -- visitante vê só o arrecadado; gasto e saldo são de integrantes
    case when c.is_member then coalesce(t.spent, 0)::bigint end,
    case when c.is_member then (coalesce(t.raised, 0) - coalesce(t.spent, 0))::bigint end,
    f.group_id,
    g.name
  from public.funds f
  cross join caller c
  left join totals t on t.fund_id = f.id
  left join public.member_groups g on g.id = f.group_id
  where (f.visibility = 'public' and f.is_active)
     or (c.is_member and f.visibility in ('public', 'members'))
     or (c.is_member and f.visibility = 'group' and private.is_group_member(f.group_id))
  order by f.is_active desc, f.created_at
$$;
revoke execute on function public.fund_overview() from public;
grant execute on function public.fund_overview() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Operações do grupo
-- ---------------------------------------------------------------------------
create function public.create_member_group(p_name text, p_description text default null) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_active_member() then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  insert into public.member_groups (name, description, created_by)
  values (btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), (select auth.uid()))
  returning id into v_id;
  insert into public.member_group_members (group_id, member_id, is_manager, added_by)
  values (v_id, (select auth.uid()), true, (select auth.uid()));
  insert into public.forum_categories (slug, name, description, position, group_id)
  values ('grupo-' || left(replace(v_id::text, '-', ''), 12), btrim(p_name),
          left(coalesce(nullif(btrim(coalesce(p_description, '')), ''), 'Conversas do grupo.'), 300), 900, v_id);
  perform private.log_audit('group.create', 'member_groups', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

create function public.group_add_member(p_group_id uuid, p_member_id uuid, p_as_manager boolean default false)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (private.is_group_manager(p_group_id) or private.has_permission('members.manage')) then
    raise exception 'Só os responsáveis do grupo adicionam pessoas' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.member_groups where id = p_group_id) then
    raise exception 'Grupo não encontrado' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.members where id = p_member_id and status = 'active') then
    raise exception 'Só integrantes ativos entram em grupos' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.member_group_members where group_id = p_group_id and member_id = p_member_id) then
    raise exception 'Esta pessoa já participa do grupo' using errcode = 'check_violation';
  end if;
  insert into public.member_group_members (group_id, member_id, is_manager, added_by)
  values (p_group_id, p_member_id, coalesce(p_as_manager, false), (select auth.uid()));
  perform private.log_audit('group.member_added', 'member_groups', p_group_id::text,
    jsonb_build_object('member_id', p_member_id, 'is_manager', coalesce(p_as_manager, false)));
end;
$$;

-- Remove alguém (responsável ou administração) ou sai do grupo (a própria pessoa).
-- O grupo nunca fica sem responsável enquanto houver participantes.
create function public.group_remove_member(p_group_id uuid, p_member_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_row public.member_group_members;
begin
  if not (p_member_id = (select auth.uid()) or private.is_group_manager(p_group_id)
          or private.has_permission('members.manage')) then
    raise exception 'Só os responsáveis do grupo removem pessoas' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.member_groups where id = p_group_id for update;
  select * into v_row from public.member_group_members where group_id = p_group_id and member_id = p_member_id;
  if not found then
    raise exception 'Esta pessoa não participa do grupo' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.member_group_members where group_id = p_group_id and member_id <> p_member_id) then
    raise exception 'É a última pessoa do grupo: para encerrar, exclua o grupo' using errcode = 'check_violation';
  end if;
  if v_row.is_manager and not exists (
    select 1 from public.member_group_members
    where group_id = p_group_id and member_id <> p_member_id and is_manager
  ) then
    raise exception 'O grupo ficaria sem responsável: torne outra pessoa responsável antes'
      using errcode = 'check_violation';
  end if;
  delete from public.member_group_members where group_id = p_group_id and member_id = p_member_id;
  -- deixa de ser responsável pelas caixinhas do grupo
  delete from public.fund_managers fm
   using public.funds f
   where fm.fund_id = f.id and f.group_id = p_group_id and fm.member_id = p_member_id;
  perform private.log_audit(
    case when p_member_id = (select auth.uid()) then 'group.member_left' else 'group.member_removed' end,
    'member_groups', p_group_id::text, jsonb_build_object('member_id', p_member_id));
end;
$$;

create function public.group_set_manager(p_group_id uuid, p_member_id uuid, p_is_manager boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (private.is_group_manager(p_group_id) or private.has_permission('members.manage')) then
    raise exception 'Só os responsáveis do grupo mudam responsáveis' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.member_groups where id = p_group_id for update;
  if not exists (select 1 from public.member_group_members where group_id = p_group_id and member_id = p_member_id) then
    raise exception 'Esta pessoa não participa do grupo' using errcode = 'no_data_found';
  end if;
  if not p_is_manager and not exists (
    select 1 from public.member_group_members
    where group_id = p_group_id and member_id <> p_member_id and is_manager
  ) then
    raise exception 'O grupo precisa de ao menos um responsável' using errcode = 'check_violation';
  end if;
  update public.member_group_members set is_manager = p_is_manager
   where group_id = p_group_id and member_id = p_member_id;
  perform private.log_audit('group.manager_set', 'member_groups', p_group_id::text,
    jsonb_build_object('member_id', p_member_id, 'is_manager', p_is_manager));
end;
$$;

-- Exclui o grupo e o fórum dele. Caixinhas do grupo precisam ser excluídas
-- antes (o livro-caixa não some junto). Devolve os caminhos das fotos do
-- fórum para o servidor apagar do storage.
create function public.delete_member_group(p_group_id uuid) returns setof text
language plpgsql security definer
set search_path = ''
as $$
declare v_category uuid;
begin
  if not private.is_group_manager(p_group_id) then
    raise exception 'Só os responsáveis excluem o grupo' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.funds where group_id = p_group_id) then
    raise exception 'O grupo tem caixinhas: exclua-as antes (ou mantenha o grupo)' using errcode = 'check_violation';
  end if;
  select id into v_category from public.forum_categories where group_id = p_group_id;
  return query
    select ph.path from public.forum_post_photos ph
    join public.forum_posts p on p.id = ph.post_id
    join public.forum_topics t on t.id = p.topic_id
    where t.category_id = v_category;
  delete from public.forum_topics where category_id = v_category;
  delete from public.member_groups where id = p_group_id;
  perform private.log_audit('group.delete', 'member_groups', p_group_id::text, '{}'::jsonb);
end;
$$;

create function public.create_group_fund(p_group_id uuid, p_name text, p_description text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_group_manager(p_group_id) then
    raise exception 'Só os responsáveis do grupo criam a caixinha do grupo' using errcode = 'insufficient_privilege';
  end if;
  insert into public.funds (name, description, visibility, group_id, created_by)
  values (btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), 'group', p_group_id, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function
  public.create_member_group(text, text),
  public.group_add_member(uuid, uuid, boolean),
  public.group_remove_member(uuid, uuid),
  public.group_set_manager(uuid, uuid, boolean),
  public.delete_member_group(uuid),
  public.create_group_fund(uuid, text, text)
  from public, anon;
grant execute on function
  public.create_member_group(text, text),
  public.group_add_member(uuid, uuid, boolean),
  public.group_remove_member(uuid, uuid),
  public.group_set_manager(uuid, uuid, boolean),
  public.delete_member_group(uuid),
  public.create_group_fund(uuid, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Funções existentes passam a respeitar o grupo
-- ---------------------------------------------------------------------------
create or replace function public.forum_create_topic(p_category_id uuid, p_title text, p_body text)
returns table (topic_id uuid, post_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare v_topic uuid; v_post uuid;
begin
  if not private.is_active_member() then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.forum_categories where id = p_category_id and is_active)
     or not private.can_see_forum_category(p_category_id) then
    raise exception 'Categoria inválida' using errcode = 'check_violation';
  end if;
  insert into public.forum_topics (category_id, author_id, title)
  values (p_category_id, (select auth.uid()), btrim(p_title))
  returning id into v_topic;
  insert into public.forum_posts (topic_id, author_id, body, is_opening)
  values (v_topic, (select auth.uid()), btrim(p_body), true)
  returning id into v_post;
  insert into public.forum_reads (member_id, topic_id) values ((select auth.uid()), v_topic);
  return query select v_topic, v_post;
end;
$$;

create or replace function public.forum_moderate_topic(p_topic_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_moderate_topic(p_topic_id) then
    raise exception 'Sem permissão para moderar' using errcode = 'insufficient_privilege';
  end if;
  if p_action not in ('pin', 'unpin', 'lock', 'unlock', 'hide', 'unhide') then
    raise exception 'Ação inválida' using errcode = 'check_violation';
  end if;
  update public.forum_topics set
    is_pinned = case p_action when 'pin' then true when 'unpin' then false else is_pinned end,
    is_locked = case p_action when 'lock' then true when 'unlock' then false else is_locked end,
    is_hidden = case p_action when 'hide' then true when 'unhide' then false else is_hidden end,
    hidden_reason = case p_action
      when 'hide' then nullif(btrim(coalesce(p_reason, '')), '')
      when 'unhide' then null
      else hidden_reason end
  where id = p_topic_id;
  if not found then
    raise exception 'Tópico não encontrado' using errcode = 'no_data_found';
  end if;
  perform private.log_audit(p_action, 'forum_topics', p_topic_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.forum_set_post_hidden(p_post_id uuid, p_hidden boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_moderate_topic((select topic_id from public.forum_posts where id = p_post_id)) then
    raise exception 'Sem permissão para moderar' using errcode = 'insufficient_privilege';
  end if;
  update public.forum_posts set is_hidden = p_hidden where id = p_post_id and not is_opening;
  if not found then
    raise exception 'Mensagem não encontrada (para a abertura, oculte o tópico)' using errcode = 'no_data_found';
  end if;
  perform private.log_audit(case when p_hidden then 'hide' else 'unhide' end, 'forum_posts', p_post_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.fund_cashflow(p_fund_id uuid)
returns table (month date, income_cents bigint, expense_cents bigint)
language sql stable security definer
set search_path = ''
as $$
  select
    date_trunc('month', l.occurred_on)::date,
    coalesce(sum(l.amount_cents * case when l.reverses_id is null then 1 else -1 end)
             filter (where l.kind = 'income'), 0)::bigint,
    coalesce(sum(l.amount_cents * case when l.reverses_id is null then 1 else -1 end)
             filter (where l.kind = 'expense'), 0)::bigint
  from public.ledger_entries l
  join public.funds f on f.id = l.fund_id
  where l.fund_id = p_fund_id
    and (select private.can_view_fund(p_fund_id))
  group by 1
  order by 1 desc
  limit 60
$$;

create or replace function public.fund_expenses(p_fund_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  occurred_on date,
  category text,
  description text,
  amount_cents bigint,
  is_reversal boolean,
  total bigint
)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.occurred_on, l.category, l.description, l.amount_cents, l.reverses_id is not null,
         count(*) over ()
  from public.ledger_entries l
  where l.fund_id = p_fund_id
    and l.kind = 'expense'
    and (select private.can_view_fund(p_fund_id))
  order by l.occurred_on desc, l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 100))
  offset greatest(0, coalesce(p_offset, 0))
$$;

create or replace function public.finance_set_fund_manager(p_fund_id uuid, p_member_id uuid, p_active boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.funds where id = p_fund_id) then
    raise exception 'Caixinha não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.can_configure_fund(p_fund_id) then
    raise exception 'Sem permissão para designar responsáveis' using errcode = 'insufficient_privilege';
  end if;

  if p_active then
    if not exists (select 1 from public.members where id = p_member_id and status = 'active') then
      raise exception 'Só integrantes ativos podem ser responsáveis' using errcode = 'check_violation';
    end if;
    if exists (
      select 1 from public.funds f
      where f.id = p_fund_id and f.group_id is not null
        and not exists (select 1 from public.member_group_members g
                        where g.group_id = f.group_id and g.member_id = p_member_id)
    ) then
      raise exception 'Na caixinha de um grupo, só participantes do grupo podem ser responsáveis'
        using errcode = 'check_violation';
    end if;
    insert into public.fund_managers (fund_id, member_id, added_by)
    values (p_fund_id, p_member_id, (select auth.uid()))
    on conflict do nothing;
  else
    delete from public.fund_managers where fund_id = p_fund_id and member_id = p_member_id;
  end if;

  perform private.log_audit(
    case when p_active then 'finance.manager_added' else 'finance.manager_removed' end,
    'fund_managers', p_fund_id::text, jsonb_build_object('member_id', p_member_id));
end;
$$;

create or replace function public.finance_list_fund_managers(p_fund_id uuid)
returns table (member_id uuid, display_name text, added_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.can_configure_fund(p_fund_id) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  return query
  select fm.member_id, p.display_name, fm.added_at
  from public.fund_managers fm
  join public.profiles p on p.member_id = fm.member_id
  where fm.fund_id = p_fund_id
  order by fm.added_at;
end;
$$;

create or replace function public.delete_fund(p_fund_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_name text;
begin
  select name into v_name from public.funds where id = p_fund_id for update;
  if not found then
    raise exception 'Caixinha não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.can_configure_fund(p_fund_id) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.ledger_entries where fund_id = p_fund_id) then
    raise exception 'Esta caixinha tem lançamentos e não pode ser excluída. Encerre-a para parar de receber.'
      using errcode = 'check_violation';
  end if;
  delete from public.funds where id = p_fund_id;
  perform private.log_audit('delete', 'funds', p_fund_id::text, jsonb_build_object('name', v_name));
end;
$$;
