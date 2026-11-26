-- Governança: órgãos, mandatos e transição de gestão, por organização.
--
-- Decisões desta etapa
--   * um mandato junta pessoa, cargo e período dentro de um órgão; por isso não
--     há tabela `officers` separada (seria a mesma informação duas vezes);
--   * mandato não se apaga: encerra-se com `ends_on`. Se a conta da pessoa for
--     excluída (LGPD), `member_id` vira nulo e o histórico do cargo continua;
--   * um cargo tem um titular por vez em cada órgão;
--   * a transição de gestão é uma lista de itens assináveis; quem a conclui
--     precisa da permissão própria e não pode ser quem a abriu;
--   * conceder a função (papel) pelo mandato fica para a Etapa 3, junto com o
--     RBAC com escopo. Hoje o mandato registra quem ocupa o cargo e quando.
--
-- Leitura: integrantes ativos veem órgãos e mandatos (a composição da diretoria
-- não é sigilosa dentro da comunidade). Escrita: `governance.manage`.

insert into public.permissions (key, description) values
  ('governance.view', 'Ver a governança com detalhes de gestão'),
  ('governance.manage', 'Gerir órgãos, cargos, mandatos e itens de transição'),
  ('governance.approve_transition', 'Concluir a transição de gestão');
insert into public.role_permissions (role, permission) values
  ('administrador', 'governance.view'),
  ('administrador', 'governance.manage'),
  ('administrador', 'governance.approve_transition');

create table public.governance_bodies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 3 and 80),
  kind text not null check (kind in ('assembleia', 'diretoria', 'conselho', 'comissao', 'outro')),
  is_active boolean not null default true,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);
alter table public.governance_bodies enable row level security;

create table public.mandates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  body_id uuid not null,
  member_id uuid references public.members (id) on delete set null,
  office text not null check (char_length(btrim(office)) between 2 and 60),
  starts_on date not null,
  ends_on date,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint mandates_period_check check (ends_on is null or ends_on >= starts_on),
  constraint mandates_body_fk foreign key (body_id, organization_id)
    references public.governance_bodies (id, organization_id) on delete restrict
);
create index mandates_body_idx on public.mandates (body_id, starts_on desc);
create index mandates_member_idx on public.mandates (member_id) where member_id is not null;
alter table public.mandates enable row level security;

-- Um titular por cargo, por órgão, em cada momento: períodos do mesmo cargo
-- não se sobrepõem.
create function private.mandates_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- período invertido é barrado pelo CHECK da tabela
  if new.ends_on is not null and new.ends_on < new.starts_on then
    return new;
  end if;
  perform 1 from public.governance_bodies where id = new.body_id for update;
  if exists (
    select 1 from public.mandates x
    where x.body_id = new.body_id
      and lower(x.office) = lower(new.office)
      and x.id <> new.id
      and daterange(x.starts_on, coalesce(x.ends_on, 'infinity'::date), '[]')
          && daterange(new.starts_on, coalesce(new.ends_on, 'infinity'::date), '[]')
  ) then
    raise exception 'Este cargo já tem titular no período informado'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger mandates_guard before insert or update on public.mandates
  for each row execute function private.mandates_guard();

-- Mandato não se apaga; do que já foi registrado só muda o fim do período, e o
-- vínculo com a pessoa some se a conta for excluída.
create function private.mandates_immutable() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'ends_on' - 'member_id' - 'created_by')
         = (to_jsonb(old) - 'ends_on' - 'member_id' - 'created_by')
     and (new.member_id is not distinct from old.member_id or new.member_id is null) then
    return new;
  end if;
  raise exception 'Mandato não se apaga nem se reescreve; encerre-o com a data final'
    using errcode = 'restrict_violation';
end;
$$;
create trigger mandates_immutable before update or delete on public.mandates
  for each row execute function private.mandates_immutable();

create trigger governance_bodies_audit after insert or update on public.governance_bodies
  for each row execute function private.audit_row_change('id');
create trigger mandates_audit after insert or update on public.mandates
  for each row execute function private.audit_row_change('id');

-- ---------------------------------------------------------------------------
-- Transição de gestão
-- ---------------------------------------------------------------------------
create table public.transition_checklists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  status text not null default 'aberta' check (status in ('aberta', 'concluida')),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_by uuid references public.members (id) on delete set null,
  completed_at timestamptz,
  unique (id, organization_id),
  constraint transition_completed_consistent check (
    (status = 'concluida') = (completed_at is not null)
  )
);
alter table public.transition_checklists enable row level security;

create table public.transition_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.transition_checklists (id) on delete cascade,
  position smallint not null check (position between 1 and 200),
  description text not null check (char_length(btrim(description)) between 3 and 200),
  signed_by uuid references public.members (id) on delete set null,
  signed_at timestamptz,
  unique (checklist_id, position)
);
alter table public.transition_items enable row level security;

create function private.transition_open_only() returns trigger
language plpgsql
set search_path = ''
as $$
declare v_status text;
begin
  select status into v_status from public.transition_checklists
   where id = coalesce(new.checklist_id, old.checklist_id);
  if v_status = 'concluida' then
    raise exception 'A transição já foi concluída e não pode mais mudar'
      using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger transition_items_open before insert or update or delete on public.transition_items
  for each row execute function private.transition_open_only();

create function private.transition_checklist_frozen() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'concluida' and (tg_op = 'DELETE' or new.status = 'concluida') then
    -- só o vínculo com quem concluiu pode virar nulo (exclusão de conta)
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'completed_by' - 'created_by')
           = (to_jsonb(old) - 'completed_by' - 'created_by') then
      return new;
    end if;
    raise exception 'A transição já foi concluída e não pode mais mudar'
      using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger transition_checklists_frozen before update or delete on public.transition_checklists
  for each row execute function private.transition_checklist_frozen();

create trigger transition_checklists_audit after insert or update on public.transition_checklists
  for each row execute function private.audit_row_change('id');

-- Quem assina o item é quem está logado; não dá para assinar por outra pessoa.
create function public.sign_transition_item(p_item_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_item public.transition_items;
begin
  if not private.has_permission('governance.manage') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_item from public.transition_items where id = p_item_id for update;
  if not found then
    raise exception 'Item não encontrado' using errcode = 'no_data_found';
  end if;
  if v_item.signed_at is not null then
    raise exception 'Item já assinado' using errcode = 'check_violation';
  end if;
  update public.transition_items
     set signed_by = (select auth.uid()), signed_at = now()
   where id = p_item_id;
  perform private.log_audit('sign', 'transition_items', p_item_id::text,
    jsonb_build_object('checklist_id', v_item.checklist_id));
end;
$$;

-- Conclui a transição: todos os itens assinados e quem conclui não é quem abriu.
create function public.complete_transition(p_checklist_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_list public.transition_checklists;
  v_total integer;
  v_open integer;
begin
  if not private.has_permission('governance.approve_transition') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_list from public.transition_checklists where id = p_checklist_id for update;
  if not found then
    raise exception 'Transição não encontrada' using errcode = 'no_data_found';
  end if;
  if v_list.status <> 'aberta' then
    raise exception 'Transição já concluída' using errcode = 'check_violation';
  end if;
  if v_list.created_by is not distinct from (select auth.uid()) then
    raise exception 'Quem abriu a transição não pode concluí-la' using errcode = 'check_violation';
  end if;
  select count(*), count(*) filter (where signed_at is null)
    into v_total, v_open from public.transition_items where checklist_id = p_checklist_id;
  if v_total = 0 or v_open > 0 then
    raise exception 'Todos os itens precisam estar assinados' using errcode = 'check_violation';
  end if;
  update public.transition_checklists
     set status = 'concluida', completed_by = (select auth.uid()), completed_at = now()
   where id = p_checklist_id;
end;
$$;

revoke execute on function public.sign_transition_item(uuid), public.complete_transition(uuid)
  from public, anon;
grant execute on function public.sign_transition_item(uuid), public.complete_transition(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
-- `private.is_active_member()` já existe (diretório) e é reaproveitada.

grant select on public.governance_bodies, public.mandates to authenticated;
grant insert (organization_id, name, kind, created_by) on public.governance_bodies to authenticated;
grant update (name, is_active) on public.governance_bodies to authenticated;
grant insert (organization_id, body_id, member_id, office, starts_on, ends_on, created_by)
  on public.mandates to authenticated;
grant update (ends_on) on public.mandates to authenticated;

create policy governance_bodies_select on public.governance_bodies
  for select to authenticated using ((select private.is_active_member()));
create policy governance_bodies_insert on public.governance_bodies
  for insert to authenticated
  with check ((select private.has_permission('governance.manage')) and created_by = (select auth.uid()));
create policy governance_bodies_update on public.governance_bodies
  for update to authenticated
  using ((select private.has_permission('governance.manage')))
  with check ((select private.has_permission('governance.manage')));

create policy mandates_select on public.mandates
  for select to authenticated using ((select private.is_active_member()));
create policy mandates_insert on public.mandates
  for insert to authenticated
  with check ((select private.has_permission('governance.manage')) and created_by = (select auth.uid()));
create policy mandates_update on public.mandates
  for update to authenticated
  using ((select private.has_permission('governance.manage')))
  with check ((select private.has_permission('governance.manage')));

-- Checklists e itens: gestão lê e escreve; ninguém apaga checklist concluída.
grant select on public.transition_checklists, public.transition_items to authenticated;
grant insert (organization_id, title, created_by) on public.transition_checklists to authenticated;
grant insert (checklist_id, position, description) on public.transition_items to authenticated;
grant update (description) on public.transition_items to authenticated;
grant delete on public.transition_items to authenticated;

create policy transition_checklists_select on public.transition_checklists
  for select to authenticated
  using ((select private.has_permission('governance.view'))
         or (select private.has_permission('governance.manage')));
create policy transition_checklists_insert on public.transition_checklists
  for insert to authenticated
  with check ((select private.has_permission('governance.manage')) and created_by = (select auth.uid()));

create policy transition_items_select on public.transition_items
  for select to authenticated
  using ((select private.has_permission('governance.view'))
         or (select private.has_permission('governance.manage')));
create policy transition_items_insert on public.transition_items
  for insert to authenticated
  with check ((select private.has_permission('governance.manage')));
create policy transition_items_update on public.transition_items
  for update to authenticated
  using ((select private.has_permission('governance.manage')) and signed_at is null)
  with check ((select private.has_permission('governance.manage')) and signed_at is null);
create policy transition_items_delete on public.transition_items
  for delete to authenticated
  using ((select private.has_permission('governance.manage')) and signed_at is null);
