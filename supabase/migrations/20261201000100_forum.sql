-- Fórum: categorias, tópicos e respostas, só para integrantes ativos.
--
-- Quem faz o quê
--   * integrante ativo: lê, abre tópico, responde, anexa até 4 fotos por
--     mensagem, edita e apaga o que é seu (o tópico, só enquanto ninguém mais
--     respondeu);
--   * `forum.moderate` (moderador e administrador): fixa, fecha e oculta
--     tópicos, oculta respostas e apaga tópicos;
--   * `forum.manage` (administrador): cria e edita categorias.
--
-- Privacidade
--   * visitantes não veem nada;
--   * o conteúdo oculto continua visível para quem escreveu e para a moderação;
--   * se a conta for excluída, as mensagens da pessoa somem; o tópico que ela
--     abriu fica, sem autoria e sem a mensagem de abertura, para não apagar as
--     respostas dos outros;
--   * a auditoria guarda só IDs e ações, nunca o texto.

insert into public.permissions (key, description) values
  ('forum.moderate', 'Moderar o fórum: fixar, fechar e ocultar tópicos e respostas'),
  ('forum.manage', 'Gerenciar as categorias do fórum');
insert into public.role_permissions (role, permission) values
  ('moderador', 'forum.moderate'),
  ('administrador', 'forum.moderate'),
  ('administrador', 'forum.manage');

create function private.can_moderate_forum() returns boolean
language sql stable security definer
set search_path = ''
as $$ select private.has_permission('forum.moderate') $$;
revoke execute on function private.can_moderate_forum() from public, anon;
grant execute on function private.can_moderate_forum() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table public.forum_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 40),
  name text not null unique check (char_length(btrim(name)) between 2 and 60),
  description text check (char_length(description) <= 300),
  position smallint not null default 0 check (position between 0 and 999),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.forum_categories enable row level security;

insert into public.forum_categories (slug, name, description, position) values
  ('geral', 'Geral', 'Conversas sobre a república e a turma.', 10),
  ('oportunidades', 'Oportunidades', 'Vagas de emprego, estágio, indicações e parcerias.', 20),
  ('encontros', 'Encontros', 'Combinar churrascos, viagens e reencontros.', 30);

create table public.forum_topics (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.forum_categories (id) on delete restrict,
  author_id uuid references public.members (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  is_pinned boolean not null default false,
  is_locked boolean not null default false,
  is_hidden boolean not null default false,
  hidden_reason text check (char_length(hidden_reason) <= 200),
  post_count integer not null default 0,
  last_post_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.forum_topics enable row level security;
create index forum_topics_category_idx on public.forum_topics (category_id, is_pinned desc, last_post_at desc);
create index forum_topics_author_idx on public.forum_topics (author_id) where author_id is not null;

create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.forum_topics (id) on delete cascade,
  author_id uuid not null references public.members (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  is_opening boolean not null default false,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
alter table public.forum_posts enable row level security;
create index forum_posts_topic_idx on public.forum_posts (topic_id, created_at);
create index forum_posts_author_idx on public.forum_posts (author_id);
create unique index forum_posts_one_opening on public.forum_posts (topic_id) where is_opening;

create table public.forum_post_photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.forum_posts (id) on delete cascade,
  path text not null check (char_length(path) <= 200),
  position smallint not null check (position between 0 and 3),
  created_at timestamptz not null default now(),
  unique (post_id, position)
);
alter table public.forum_post_photos enable row level security;

create table public.forum_reads (
  member_id uuid not null references public.members (id) on delete cascade,
  topic_id uuid not null references public.forum_topics (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (member_id, topic_id)
);
alter table public.forum_reads enable row level security;

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------
-- Contagem e data da última mensagem, mantidas pelo banco.
create function private.forum_topic_stats() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_topic uuid := coalesce(new.topic_id, old.topic_id);
begin
  update public.forum_topics t
     set post_count = (select count(*) from public.forum_posts p where p.topic_id = v_topic),
         last_post_at = coalesce(
           (select max(p.created_at) from public.forum_posts p where p.topic_id = v_topic), t.created_at)
   where t.id = v_topic;
  return null;
end;
$$;
create trigger forum_posts_stats after insert or delete on public.forum_posts
  for each row execute function private.forum_topic_stats();

-- Edição: marca a data; o autor só muda o texto.
create function private.forum_post_edit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  return new;
end;
$$;
create trigger forum_posts_edit before update on public.forum_posts
  for each row execute function private.forum_post_edit();

create function private.forum_photo_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.forum_post_photos where post_id = new.post_id) >= 4 then
    raise exception 'Cada mensagem aceita até 4 fotos' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger forum_post_photos_limit before insert on public.forum_post_photos
  for each row execute function private.forum_photo_limit();

-- Apagar por outra pessoa (moderação) fica na auditoria; só IDs.
create function private.audit_forum_delete() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.author_id is distinct from (select auth.uid()) and (select auth.uid()) is not null then
    insert into public.audit_logs (actor_id, action, entity, entity_id, details)
    values ((select auth.uid()), 'moderate_delete', tg_table_name, old.id::text,
            jsonb_build_object('author_id', old.author_id));
  end if;
  return old;
end;
$$;
create trigger forum_topics_audit_delete after delete on public.forum_topics
  for each row execute function private.audit_forum_delete();
create trigger forum_posts_audit_delete after delete on public.forum_posts
  for each row execute function private.audit_forum_delete();

create trigger forum_categories_audit after insert or update on public.forum_categories
  for each row execute function private.audit_row_change('id');

-- ---------------------------------------------------------------------------
-- Leitura
-- ---------------------------------------------------------------------------
grant select on public.forum_categories to authenticated;
grant insert (slug, name, description, position, is_active) on public.forum_categories to authenticated;
grant update (name, description, position, is_active) on public.forum_categories to authenticated;
create policy forum_categories_select on public.forum_categories
  for select to authenticated
  using ((select private.is_active_member())
         and (is_active or (select private.has_permission('forum.manage'))));
create policy forum_categories_insert on public.forum_categories
  for insert to authenticated with check ((select private.has_permission('forum.manage')));
create policy forum_categories_update on public.forum_categories
  for update to authenticated
  using ((select private.has_permission('forum.manage')))
  with check ((select private.has_permission('forum.manage')));

-- Sem passar pela RLS de `forum_posts` (que consulta `forum_topics`), para não
-- haver recursão entre as políticas.
create function private.forum_topic_has_other_authors(p_topic_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.forum_posts p
    where p.topic_id = p_topic_id and p.author_id <> (select auth.uid())
  )
$$;
revoke execute on function private.forum_topic_has_other_authors(uuid) from public, anon;
grant execute on function private.forum_topic_has_other_authors(uuid) to authenticated, service_role;

grant select on public.forum_topics to authenticated;
grant update (title) on public.forum_topics to authenticated;
grant delete on public.forum_topics to authenticated;
create policy forum_topics_select on public.forum_topics
  for select to authenticated
  using (
    (select private.is_active_member())
    and (not is_hidden or author_id = (select auth.uid()) or (select private.can_moderate_forum()))
  );
create policy forum_topics_update_title on public.forum_topics
  for update to authenticated
  using (author_id = (select auth.uid()) and (select private.is_active_member()))
  with check (author_id = (select auth.uid()));
-- O autor apaga o tópico enquanto ninguém mais respondeu; a moderação sempre.
create policy forum_topics_delete on public.forum_topics
  for delete to authenticated
  using (
    (select private.can_moderate_forum())
    or (
      author_id = (select auth.uid())
      and (select private.is_active_member())
      and not private.forum_topic_has_other_authors(id)
    )
  );

grant select on public.forum_posts to authenticated;
grant insert (topic_id, author_id, body) on public.forum_posts to authenticated;
grant update (body) on public.forum_posts to authenticated;
grant delete on public.forum_posts to authenticated;
create policy forum_posts_select on public.forum_posts
  for select to authenticated
  using (
    exists (select 1 from public.forum_topics t where t.id = topic_id)
    and (not is_hidden or author_id = (select auth.uid()) or (select private.can_moderate_forum()))
  );
-- Resposta: tópico visível e aberto (a moderação responde mesmo em tópico fechado).
create policy forum_posts_insert on public.forum_posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.is_active_member())
    and exists (
      select 1 from public.forum_topics t
      where t.id = topic_id and not t.is_hidden
        and (not t.is_locked or (select private.can_moderate_forum()))
    )
  );
create policy forum_posts_update on public.forum_posts
  for update to authenticated
  using (author_id = (select auth.uid()) and (select private.is_active_member()))
  with check (author_id = (select auth.uid()));
-- A mensagem de abertura sai junto com o tópico, não sozinha.
create policy forum_posts_delete on public.forum_posts
  for delete to authenticated
  using (
    not is_opening
    and (
      (author_id = (select auth.uid()) and (select private.is_active_member()))
      or (select private.can_moderate_forum())
    )
  );

grant select on public.forum_post_photos to authenticated;
grant insert (post_id, path, position) on public.forum_post_photos to authenticated;
grant delete on public.forum_post_photos to authenticated;
create policy forum_post_photos_select on public.forum_post_photos
  for select to authenticated
  using (exists (select 1 from public.forum_posts p where p.id = post_id));
create policy forum_post_photos_insert on public.forum_post_photos
  for insert to authenticated
  with check (exists (select 1 from public.forum_posts p
                      where p.id = post_id and p.author_id = (select auth.uid())));
create policy forum_post_photos_delete on public.forum_post_photos
  for delete to authenticated
  using (exists (select 1 from public.forum_posts p
                 where p.id = post_id and p.author_id = (select auth.uid())));

grant select on public.forum_reads to authenticated;
create policy forum_reads_select on public.forum_reads
  for select to authenticated using (member_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------------
-- Abre o tópico já com a mensagem de abertura. Devolve os dois IDs.
create function public.forum_create_topic(p_category_id uuid, p_title text, p_body text)
returns table (topic_id uuid, post_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare v_topic uuid; v_post uuid;
begin
  if not private.is_active_member() then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.forum_categories where id = p_category_id and is_active) then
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

-- Registra a leitura do tópico por quem está logado.
create function public.forum_mark_read(p_topic_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_active_member() then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  insert into public.forum_reads (member_id, topic_id, last_read_at)
  values ((select auth.uid()), p_topic_id, now())
  on conflict (member_id, topic_id) do update set last_read_at = excluded.last_read_at;
end;
$$;

-- Moderação de tópico: fixar, fechar, ocultar (e o inverso).
create function public.forum_moderate_topic(p_topic_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_moderate_forum() then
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

create function public.forum_set_post_hidden(p_post_id uuid, p_hidden boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_moderate_forum() then
    raise exception 'Sem permissão para moderar' using errcode = 'insufficient_privilege';
  end if;
  update public.forum_posts set is_hidden = p_hidden where id = p_post_id and not is_opening;
  if not found then
    raise exception 'Mensagem não encontrada (para a abertura, oculte o tópico)' using errcode = 'no_data_found';
  end if;
  perform private.log_audit(case when p_hidden then 'hide' else 'unhide' end, 'forum_posts', p_post_id::text, '{}'::jsonb);
end;
$$;

-- Lista de tópicos com aviso de novidade, filtro por categoria e busca no
-- título e nas mensagens (sem acento, sem diferenciar maiúsculas). Roda com os
-- direitos de quem chama: a RLS decide o que aparece.
create function public.forum_topic_list(
  p_category_id uuid default null,
  p_query text default null,
  p_limit integer default 100
)
returns table (
  id uuid, category_id uuid, author_id uuid, title text,
  is_pinned boolean, is_locked boolean, is_hidden boolean,
  post_count integer, last_post_at timestamptz, created_at timestamptz,
  is_unread boolean
)
language sql stable
set search_path = ''
as $$
  select t.id, t.category_id, t.author_id, t.title, t.is_pinned, t.is_locked, t.is_hidden,
         t.post_count, t.last_post_at, t.created_at,
         (r.last_read_at is null or r.last_read_at < t.last_post_at) as is_unread
  from public.forum_topics t
  left join public.forum_reads r on r.topic_id = t.id and r.member_id = (select auth.uid())
  where (p_category_id is null or t.category_id = p_category_id)
    and (
      private.search_pattern(p_query) is null
      or private.fold(t.title) like private.search_pattern(p_query)
      or exists (
        select 1 from public.forum_posts p
        where p.topic_id = t.id and private.fold(p.body) like private.search_pattern(p_query)
      )
    )
  order by case when p_query is null then t.is_pinned else false end desc, t.last_post_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 200)
$$;

revoke execute on function
  public.forum_create_topic(uuid, text, text),
  public.forum_mark_read(uuid),
  public.forum_moderate_topic(uuid, text, text),
  public.forum_set_post_hidden(uuid, boolean),
  public.forum_topic_list(uuid, text, integer)
  from public, anon;
grant execute on function
  public.forum_create_topic(uuid, text, text),
  public.forum_mark_read(uuid),
  public.forum_moderate_topic(uuid, text, text),
  public.forum_set_post_hidden(uuid, boolean),
  public.forum_topic_list(uuid, text, integer)
  to authenticated;

-- Fotos: bucket privado; só o servidor grava. O caminho começa pela pessoa
-- ("<membro>/<mensagem>/<uuid>.webp"), para a exclusão de conta apagar a pasta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('forum-media', 'forum-media', false, 5242880, array['image/webp'])
on conflict (id) do nothing;
