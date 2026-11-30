-- Área da Associação, fechada a não associados (decisões de 29/11/2026).
--
--   * Adesão por convite: a gestão (`association.manage`) adiciona associados
--     direto; o pedido de adesão pelo próprio integrante é desativado.
--   * Associados (e a gestão) veem: prestação de contas, compliance (contas
--     aprovadas por período, calendário de obrigações e documentos), documentos,
--     a lista de associados ativos, as votações e a diretoria eleita.
--   * Votação com voto secreto: guarda QUEM votou (para impedir voto duplo e
--     mostrar participação) separado de EM QUÊ (cédulas sem pessoa e sem hora).
--     O resultado só aparece depois do encerramento, inclusive para a gestão.
--   * Diretoria (chapa eleita): registrada pela gestão, com cargos, pessoas e
--     período, ligada opcionalmente à votação que a elegeu. Cada cargo vira um
--     mandato da governança da Associação e pode conceder a função
--     correspondente (Etapa 3).

-- ---------------------------------------------------------------------------
-- Adesão por convite
-- ---------------------------------------------------------------------------
revoke execute on function public.association_apply() from authenticated, service_role;

create function public.association_add_member(p_member_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_category public.member_category;
begin
  if not private.can_manage_association() then
    raise exception 'Sem permissão para gerenciar a Associação' using errcode = 'insufficient_privilege';
  end if;
  select category into v_category from public.members where id = p_member_id and status = 'active';
  if not found then
    raise exception 'O integrante não está ativo' using errcode = 'check_violation';
  end if;
  if v_category = 'atual_morador' then
    raise exception 'A Associação é para ex-moradores e agregados' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.association_members where member_id = p_member_id and status = 'active') then
    raise exception 'Esta pessoa já é associada' using errcode = 'check_violation';
  end if;
  insert into public.association_members (member_id, status, decided_by, decided_at, joined_on)
  values (p_member_id, 'active', (select auth.uid()), now(), private.brt_today())
  on conflict (member_id) do update
    set status = 'active', decided_by = excluded.decided_by, decided_at = excluded.decided_at,
        joined_on = excluded.joined_on, requested_at = now();
  perform private.log_audit('association.added', 'association_members', p_member_id::text);
end;
$$;

-- Lista de associados ativos para os próprios associados (só nome e desde quando).
create function public.association_active_members()
returns table (member_id uuid, display_name text, joined_on date)
language sql stable security definer
set search_path = ''
as $$
  select am.member_id, p.display_name, am.joined_on
  from public.association_members am
  join public.members m on m.id = am.member_id and m.status = 'active'
  join public.profiles p on p.member_id = am.member_id
  where am.status = 'active' and (select private.can_see_association())
  order by p.display_name
$$;

-- ---------------------------------------------------------------------------
-- Compliance: contas aprovadas por período
-- ---------------------------------------------------------------------------
create table public.association_account_periods (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(btrim(label)) between 3 and 60),
  period_start date not null,
  period_end date not null,
  income_cents bigint not null,
  expense_cents bigint not null,
  balance_end_cents bigint not null,
  document_id uuid references public.association_documents (id) on delete set null,
  notes text check (char_length(notes) <= 500),
  approved_by uuid references public.members (id) on delete set null,
  approved_at timestamptz not null default now(),
  constraint association_account_periods_range check (period_end >= period_start)
);
create unique index association_account_periods_range_idx
  on public.association_account_periods (period_start, period_end);
alter table public.association_account_periods enable row level security;

-- Aprova as contas do período: guarda os totais do livro-caixa naquele momento
-- (entradas e saídas no período e saldo ao fim dele). Não se reabre.
create function public.association_approve_period(
  p_label text, p_start date, p_end date, p_document_id uuid default null, p_notes text default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_income bigint;
  v_expense bigint;
  v_balance bigint;
begin
  if not private.can_manage_association() then
    raise exception 'Sem permissão para gerenciar a Associação' using errcode = 'insufficient_privilege';
  end if;
  if p_end < p_start then
    raise exception 'O fim do período não pode ser antes do início' using errcode = 'check_violation';
  end if;
  if p_end >= private.brt_today() then
    raise exception 'Só é possível aprovar períodos já encerrados' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.association_account_periods
    where daterange(period_start, period_end, '[]') && daterange(p_start, p_end, '[]')
  ) then
    raise exception 'Já existe período aprovado que cobre essas datas' using errcode = 'check_violation';
  end if;
  if p_document_id is not null and not exists (select 1 from public.association_documents where id = p_document_id) then
    raise exception 'Documento não encontrado' using errcode = 'check_violation';
  end if;
  select
    coalesce(sum(amount_cents * case when reverses_id is null then 1 else -1 end)
             filter (where kind = 'income' and occurred_on between p_start and p_end), 0),
    coalesce(sum(amount_cents * case when reverses_id is null then 1 else -1 end)
             filter (where kind = 'expense' and occurred_on between p_start and p_end), 0),
    coalesce(sum(amount_cents * case when reverses_id is null then 1 else -1 end
                 * case when kind = 'income' then 1 else -1 end)
             filter (where occurred_on <= p_end), 0)
    into v_income, v_expense, v_balance
  from public.association_ledger;
  insert into public.association_account_periods
    (label, period_start, period_end, income_cents, expense_cents, balance_end_cents, document_id, notes, approved_by)
  values (btrim(p_label), p_start, p_end, v_income, v_expense, v_balance, p_document_id,
          nullif(btrim(coalesce(p_notes, '')), ''), (select auth.uid()))
  returning id into v_id;
  perform private.log_audit('association.period_approved', 'association_account_periods', v_id::text,
    jsonb_build_object('income_cents', v_income, 'expense_cents', v_expense));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Compliance: calendário de obrigações
-- ---------------------------------------------------------------------------
create table public.association_obligations (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text check (char_length(description) <= 500),
  due_on date not null,
  done_on date,
  document_id uuid references public.association_documents (id) on delete set null,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index association_obligations_due_idx on public.association_obligations (due_on);
alter table public.association_obligations enable row level security;
create trigger association_obligations_audit after insert or update or delete on public.association_obligations
  for each row execute function private.audit_row_change('id');

-- ---------------------------------------------------------------------------
-- Votações (voto secreto)
-- ---------------------------------------------------------------------------
create table public.association_polls (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  description text check (char_length(description) <= 2000),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  max_choices smallint not null default 1 check (max_choices between 1 and 20),
  cancelled_at timestamptz,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint association_polls_window check (closes_at > opens_at)
);
alter table public.association_polls enable row level security;

create table public.association_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.association_polls (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 140),
  position smallint not null,
  unique (poll_id, position),
  unique (id, poll_id)
);
alter table public.association_poll_options enable row level security;

-- Quem votou (sem a escolha).
create table public.association_poll_voters (
  poll_id uuid not null references public.association_polls (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  voted_at timestamptz not null default now(),
  primary key (poll_id, member_id)
);
alter table public.association_poll_voters enable row level security;

-- As escolhas (sem a pessoa e sem a hora): ninguém liga a cédula ao eleitor.
create table public.association_poll_ballots (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null,
  option_id uuid not null,
  constraint association_poll_ballots_option_fk foreign key (option_id, poll_id)
    references public.association_poll_options (id, poll_id) on delete cascade
);
create index association_poll_ballots_poll_idx on public.association_poll_ballots (poll_id, option_id);
alter table public.association_poll_ballots enable row level security;
-- association_poll_ballots: sem GRANT nem política. Só as funções leem.

create function public.association_create_poll(
  p_title text, p_description text, p_opens_at timestamptz, p_closes_at timestamptz,
  p_options text[], p_max_choices smallint default 1
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := coalesce(array_length(p_options, 1), 0);
begin
  if not private.can_manage_association() then
    raise exception 'Sem permissão para gerenciar a Associação' using errcode = 'insufficient_privilege';
  end if;
  if v_count < 2 or v_count > 20 then
    raise exception 'Informe de 2 a 20 opções' using errcode = 'check_violation';
  end if;
  if (select count(distinct lower(btrim(o))) from unnest(p_options) o) <> v_count then
    raise exception 'As opções precisam ser diferentes' using errcode = 'check_violation';
  end if;
  if p_closes_at <= now() then
    raise exception 'O encerramento precisa ser no futuro' using errcode = 'check_violation';
  end if;
  if p_max_choices > v_count then
    raise exception 'O número de escolhas não pode passar o de opções' using errcode = 'check_violation';
  end if;
  insert into public.association_polls (title, description, opens_at, closes_at, max_choices, created_by)
  values (btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), p_opens_at, p_closes_at,
          coalesce(p_max_choices, 1), (select auth.uid()))
  returning id into v_id;
  insert into public.association_poll_options (poll_id, label, position)
  select v_id, btrim(o.label), o.n from unnest(p_options) with ordinality as o (label, n);
  perform private.log_audit('association.poll_created', 'association_polls', v_id::text,
    jsonb_build_object('options', v_count));
  return v_id;
end;
$$;

-- Cancela uma votação que ainda não terminou (fica registrada, sem resultado).
create function public.association_cancel_poll(p_poll_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_manage_association() then
    raise exception 'Sem permissão para gerenciar a Associação' using errcode = 'insufficient_privilege';
  end if;
  update public.association_polls set cancelled_at = now()
   where id = p_poll_id and cancelled_at is null and closes_at > now();
  if not found then
    raise exception 'Só votação em andamento ou futura pode ser cancelada' using errcode = 'check_violation';
  end if;
  perform private.log_audit('association.poll_cancelled', 'association_polls', p_poll_id::text);
end;
$$;

-- Vota (só associado ativo, uma vez, dentro do prazo).
create function public.association_vote(p_poll_id uuid, p_option_ids uuid[]) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.association_polls;
  v_count integer := coalesce(array_length(p_option_ids, 1), 0);
begin
  if not private.is_associate() then
    raise exception 'Só associados ativos votam' using errcode = 'insufficient_privilege';
  end if;
  select * into v_poll from public.association_polls where id = p_poll_id for update;
  if not found then
    raise exception 'Votação não encontrada' using errcode = 'no_data_found';
  end if;
  if v_poll.cancelled_at is not null or now() < v_poll.opens_at or now() >= v_poll.closes_at then
    raise exception 'A votação não está aberta' using errcode = 'check_violation';
  end if;
  if v_count < 1 or v_count > v_poll.max_choices
     or (select count(distinct x) from unnest(p_option_ids) x) <> v_count then
    raise exception 'Escolha de 1 a % opções diferentes', v_poll.max_choices using errcode = 'check_violation';
  end if;
  if (select count(*) from public.association_poll_options where poll_id = p_poll_id and id = any (p_option_ids)) <> v_count then
    raise exception 'Opção inválida' using errcode = 'check_violation';
  end if;
  begin
    insert into public.association_poll_voters (poll_id, member_id) values (p_poll_id, (select auth.uid()));
  exception when unique_violation then
    raise exception 'Você já votou nesta votação' using errcode = 'check_violation';
  end;
  insert into public.association_poll_ballots (poll_id, option_id)
  select p_poll_id, x from unnest(p_option_ids) x;
  -- Auditoria: só que houve voto, nunca a escolha.
  perform private.log_audit('association.voted', 'association_polls', p_poll_id::text);
end;
$$;

-- Lista para a tela: situação, se a pessoa votou e a participação.
create function public.association_polls_overview()
returns table (id uuid, title text, description text, opens_at timestamptz, closes_at timestamptz,
               max_choices smallint, cancelled boolean, i_voted boolean, voters bigint)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.title, p.description, p.opens_at, p.closes_at, p.max_choices, p.cancelled_at is not null,
         exists (select 1 from public.association_poll_voters v where v.poll_id = p.id and v.member_id = (select auth.uid())),
         (select count(*) from public.association_poll_voters v where v.poll_id = p.id)
  from public.association_polls p
  where (select private.can_see_association())
  order by p.closes_at desc
$$;

-- Resultado: só depois de encerrada (nem a gestão vê antes).
create function public.association_poll_results(p_poll_id uuid)
returns table (option_id uuid, label text, votes bigint, voters bigint, associates bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_poll public.association_polls;
begin
  if not private.can_see_association() then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_poll from public.association_polls where id = p_poll_id;
  if not found then
    raise exception 'Votação não encontrada' using errcode = 'no_data_found';
  end if;
  if v_poll.cancelled_at is not null or now() < v_poll.closes_at then
    raise exception 'O resultado sai quando a votação terminar' using errcode = 'check_violation';
  end if;
  return query
    select o.id, o.label,
           (select count(*) from public.association_poll_ballots b where b.option_id = o.id),
           (select count(*) from public.association_poll_voters v where v.poll_id = p_poll_id),
           (select count(*) from public.association_members am where am.status = 'active')
    from public.association_poll_options o
    where o.poll_id = p_poll_id
    order by o.position;
end;
$$;

grant select on public.association_polls, public.association_poll_options to authenticated;
create policy association_polls_select on public.association_polls
  for select to authenticated using ((select private.can_see_association()));
create policy association_poll_options_select on public.association_poll_options
  for select to authenticated using ((select private.can_see_association()));
grant select on public.association_poll_voters to authenticated;
create policy association_poll_voters_select on public.association_poll_voters
  for select to authenticated using (member_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Diretoria (chapa eleita)
-- ---------------------------------------------------------------------------
create table public.association_board_terms (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(btrim(label)) between 3 and 80),
  starts_on date not null,
  ends_on date,
  poll_id uuid references public.association_polls (id) on delete set null,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint association_board_terms_period check (ends_on is null or ends_on >= starts_on)
);
alter table public.association_board_terms enable row level security;
alter table public.mandates
  add column board_term_id uuid references public.association_board_terms (id) on delete restrict;

-- Registra a chapa eleita. `p_seats`: [{"office": "Presidente", "member_id": uuid,
-- "role_key": "presidente" | null}]. Encerra, na véspera, os mandatos ainda
-- abertos da diretoria anterior.
create function public.association_register_board(
  p_label text, p_starts_on date, p_ends_on date, p_poll_id uuid, p_seats jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org constant uuid := '00000000-0000-4000-8000-000000000002';
  v_body uuid;
  v_term uuid;
  v_seat jsonb;
begin
  if not private.can_manage_association() then
    raise exception 'Sem permissão para gerenciar a Associação' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_seats) <> 'array' or jsonb_array_length(p_seats) < 1 or jsonb_array_length(p_seats) > 30 then
    raise exception 'Informe de 1 a 30 cargos' using errcode = 'check_violation';
  end if;
  if p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'O fim do mandato não pode ser antes do início' using errcode = 'check_violation';
  end if;
  if p_poll_id is not null and not exists (select 1 from public.association_polls where id = p_poll_id) then
    raise exception 'Votação não encontrada' using errcode = 'check_violation';
  end if;

  select id into v_body from public.governance_bodies
   where organization_id = v_org and kind = 'diretoria' order by created_at limit 1;
  if v_body is null then
    insert into public.governance_bodies (organization_id, name, kind, created_by)
    values (v_org, 'Diretoria da Associação', 'diretoria', (select auth.uid()))
    returning id into v_body;
  end if;

  -- Encerra a diretoria anterior na véspera do início da nova.
  if exists (
    select 1 from public.mandates
    where body_id = v_body and (ends_on is null or ends_on >= p_starts_on) and starts_on >= p_starts_on
  ) then
    raise exception 'Já há mandato da diretoria começando nessa data ou depois' using errcode = 'check_violation';
  end if;
  update public.mandates set ends_on = p_starts_on - 1
   where body_id = v_body and (ends_on is null or ends_on >= p_starts_on);
  update public.association_board_terms set ends_on = p_starts_on - 1
   where (ends_on is null or ends_on >= p_starts_on) and starts_on < p_starts_on;

  insert into public.association_board_terms (label, starts_on, ends_on, poll_id, created_by)
  values (btrim(p_label), p_starts_on, p_ends_on, p_poll_id, (select auth.uid()))
  returning id into v_term;

  for v_seat in select * from jsonb_array_elements(p_seats) loop
    if not exists (select 1 from public.members where id = (v_seat ->> 'member_id')::uuid and status = 'active') then
      raise exception 'Cada cargo precisa de um integrante ativo' using errcode = 'check_violation';
    end if;
    if nullif(v_seat ->> 'role_key', '') is not null
       and not exists (select 1 from public.org_roles where key = v_seat ->> 'role_key') then
      raise exception 'Função inválida' using errcode = 'check_violation';
    end if;
    insert into public.mandates
      (organization_id, body_id, member_id, office, starts_on, ends_on, created_by, role_key, board_term_id)
    values (v_org, v_body, (v_seat ->> 'member_id')::uuid, btrim(v_seat ->> 'office'), p_starts_on, p_ends_on,
            (select auth.uid()), nullif(v_seat ->> 'role_key', ''), v_term);
  end loop;

  perform private.log_audit('association.board_registered', 'association_board_terms', v_term::text,
    jsonb_build_object('seats', jsonb_array_length(p_seats)));
  return v_term;
end;
$$;

-- Diretorias (atual e anteriores) com cargos e nomes, para associados.
create function public.association_board()
returns table (term_id uuid, label text, starts_on date, ends_on date, poll_id uuid,
               office text, member_id uuid, display_name text)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.label, t.starts_on, t.ends_on, t.poll_id, m.office, m.member_id, coalesce(p.display_name, 'Ex-integrante')
  from public.association_board_terms t
  join public.mandates m on m.board_term_id = t.id
  left join public.profiles p on p.member_id = m.member_id
  where (select private.can_see_association())
  order by t.starts_on desc, m.created_at
$$;

-- ---------------------------------------------------------------------------
-- Leitura das tabelas de compliance
-- ---------------------------------------------------------------------------
grant select on public.association_account_periods, public.association_obligations, public.association_board_terms
  to authenticated;
grant insert (title, description, due_on, created_by) on public.association_obligations to authenticated;
grant update (title, description, due_on, done_on, document_id) on public.association_obligations to authenticated;
grant delete on public.association_obligations to authenticated;

create policy association_account_periods_select on public.association_account_periods
  for select to authenticated using ((select private.can_see_association()));
create policy association_board_terms_select on public.association_board_terms
  for select to authenticated using ((select private.can_see_association()));
create policy association_obligations_select on public.association_obligations
  for select to authenticated using ((select private.can_see_association()));
create policy association_obligations_insert on public.association_obligations
  for insert to authenticated
  with check ((select private.can_manage_association()) and created_by = (select auth.uid()));
create policy association_obligations_update on public.association_obligations
  for update to authenticated
  using ((select private.can_manage_association()))
  with check ((select private.can_manage_association()));
create policy association_obligations_delete on public.association_obligations
  for delete to authenticated using ((select private.can_manage_association()));

revoke execute on function
  public.association_add_member(uuid),
  public.association_active_members(),
  public.association_approve_period(text, date, date, uuid, text),
  public.association_create_poll(text, text, timestamptz, timestamptz, text[], smallint),
  public.association_cancel_poll(uuid),
  public.association_vote(uuid, uuid[]),
  public.association_polls_overview(),
  public.association_poll_results(uuid),
  public.association_register_board(text, date, date, uuid, jsonb),
  public.association_board()
  from public, anon;
grant execute on function
  public.association_add_member(uuid),
  public.association_active_members(),
  public.association_approve_period(text, date, date, uuid, text),
  public.association_create_poll(text, text, timestamptz, timestamptz, text[], smallint),
  public.association_cancel_poll(uuid),
  public.association_vote(uuid, uuid[]),
  public.association_polls_overview(),
  public.association_poll_results(uuid),
  public.association_register_board(text, date, date, uuid, jsonb),
  public.association_board()
  to authenticated;
