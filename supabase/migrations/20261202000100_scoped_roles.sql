-- Etapa 3: funções por organização (RBAC com escopo).
--
-- Uma pessoa recebe uma função (Presidente, Tesoureiro…) numa organização, com
-- período. A função vale só naquela entidade: Tesoureiro da Associação não vê
-- nem movimenta o financeiro da República.
--
-- `private.has_org_permission(permissão, organização)` é a checagem única:
--   * permissão global (`has_permission`, ou seja, administrador e superadmin)
--     continua valendo em todas as organizações, como hoje;
--   * ou uma função ativa da pessoa naquela organização concede a permissão.
--
-- O mandato (governança) pode conceder a função: ao registrar o mandato com uma
-- função, a atribuição nasce com o mesmo período e termina junto com ele.
--
-- Segregação: quem atribui funções (`roles.assign`) não atribui a si mesmo; quem
-- lança uma transação continua sem poder confirmá-la (regra da Etapa 2a).
--
-- Fica fora desta etapa: funções por módulo, grupo ou campanha (loja, vagas,
-- caixinhas) e alçadas de valor, que chegam com as caixinhas novas.

insert into public.permissions (key, description) values
  ('roles.assign', 'Atribuir e encerrar funções nas organizações'),
  ('finance.ledger_read', 'Ver o razão, as transações e os saldos');
insert into public.role_permissions (role, permission) values
  ('administrador', 'roles.assign'),
  ('administrador', 'finance.ledger_read');

-- ---------------------------------------------------------------------------
-- Funções e atribuições
-- ---------------------------------------------------------------------------
create table public.org_roles (
  key text primary key check (key ~ '^[a-z_]{3,40}$'),
  label text not null check (char_length(btrim(label)) between 3 and 60),
  description text not null check (char_length(description) <= 300),
  position smallint not null default 0
);
alter table public.org_roles enable row level security;

create table public.org_role_permissions (
  role_key text not null references public.org_roles (key) on delete cascade,
  permission text not null references public.permissions (key) on delete cascade,
  primary key (role_key, permission)
);
alter table public.org_role_permissions enable row level security;

insert into public.org_roles (key, label, description, position) values
  ('presidente', 'Presidente', 'Responde pela entidade: governança, transição de gestão e confirmação de movimentações.', 10),
  ('diretoria', 'Diretoria', 'Acompanha a governança e o financeiro da entidade, sem movimentar.', 20),
  ('administrador_financeiro', 'Administrador financeiro', 'Lança, confirma e estorna movimentações (nunca a própria).', 30),
  ('tesoureiro', 'Tesoureiro', 'Lança movimentações e acompanha o razão; outra pessoa confirma.', 40),
  ('gestor_republica', 'Gestor da República', 'Cuida do dia a dia da República: governança e acompanhamento do financeiro.', 50);

insert into public.org_role_permissions (role_key, permission) values
  ('presidente', 'governance.view'),
  ('presidente', 'governance.manage'),
  ('presidente', 'governance.approve_transition'),
  ('presidente', 'finance.ledger_read'),
  ('presidente', 'finance.ledger_confirm'),
  ('diretoria', 'governance.view'),
  ('diretoria', 'finance.ledger_read'),
  ('administrador_financeiro', 'finance.ledger_read'),
  ('administrador_financeiro', 'finance.ledger_create'),
  ('administrador_financeiro', 'finance.ledger_confirm'),
  ('tesoureiro', 'finance.ledger_read'),
  ('tesoureiro', 'finance.ledger_create'),
  ('gestor_republica', 'governance.view'),
  ('gestor_republica', 'governance.manage'),
  ('gestor_republica', 'finance.ledger_read');

create table public.user_role_assignments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  role_key text not null references public.org_roles (key) on delete restrict,
  starts_on date not null,
  ends_on date,
  mandate_id uuid unique references public.mandates (id) on delete set null,
  -- encerramento imediato (vale a partir do momento, mesmo no dia de início)
  revoked_at timestamptz,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint user_role_assignments_period check (ends_on is null or ends_on >= starts_on)
);
create index user_role_assignments_member_idx on public.user_role_assignments (member_id, organization_id);
create index user_role_assignments_org_idx on public.user_role_assignments (organization_id, role_key);
alter table public.user_role_assignments enable row level security;

-- Atribuição não se apaga nem se reescreve: só o fim do período muda.
create function private.role_assignments_immutable() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Exclusão de conta (LGPD): a atribuição sai junto com a pessoa.
  if tg_op = 'DELETE' and not exists (select 1 from public.members where id = old.member_id) then
    return old;
  end if;
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'ends_on' - 'revoked_at' - 'created_by' - 'mandate_id')
         = (to_jsonb(old) - 'ends_on' - 'revoked_at' - 'created_by' - 'mandate_id')
     and (old.revoked_at is null or new.revoked_at is not distinct from old.revoked_at)
     and (new.created_by is not distinct from old.created_by or new.created_by is null)
     and (new.mandate_id is not distinct from old.mandate_id or new.mandate_id is null) then
    return new;
  end if;
  raise exception 'Atribuição não se apaga nem se reescreve; encerre-a com a data final'
    using errcode = 'restrict_violation';
end;
$$;
create trigger user_role_assignments_immutable before update or delete on public.user_role_assignments
  for each row execute function private.role_assignments_immutable();

create trigger user_role_assignments_audit after insert or update on public.user_role_assignments
  for each row execute function private.audit_row_change('id');

-- ---------------------------------------------------------------------------
-- Checagem com escopo
-- ---------------------------------------------------------------------------
create function private.has_org_permission(p_permission text, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_permission(p_permission)
    or exists (
      select 1
      from public.user_role_assignments a
      join public.org_role_permissions rp on rp.role_key = a.role_key and rp.permission = p_permission
      join public.members m on m.id = a.member_id
      where a.member_id = (select auth.uid())
        and a.organization_id = p_org
        and m.status = 'active'
        and a.revoked_at is null
        and a.starts_on <= private.brt_today()
        and (a.ends_on is null or a.ends_on >= private.brt_today())
    )
$$;
revoke execute on function private.has_org_permission(text, uuid) from public, anon;
grant execute on function private.has_org_permission(text, uuid) to authenticated, service_role;

create function private.can_read_ledger(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_permission('finance.write')
      or private.has_org_permission('finance.ledger_read', p_org)
      or private.has_org_permission('finance.ledger_create', p_org)
      or private.has_org_permission('finance.ledger_confirm', p_org)
$$;
revoke execute on function private.can_read_ledger(uuid) from public, anon;
grant execute on function private.can_read_ledger(uuid) to authenticated, service_role;

-- Funções ativas de quem está logado (para as telas mostrarem o que cabe a cada um).
create function public.my_org_permissions()
returns table (organization_id uuid, permission text)
language sql stable security definer
set search_path = ''
as $$
  select distinct a.organization_id, rp.permission
  from public.user_role_assignments a
  join public.org_role_permissions rp on rp.role_key = a.role_key
  join public.members m on m.id = a.member_id
  where a.member_id = (select auth.uid())
    and m.status = 'active'
    and a.revoked_at is null
    and a.starts_on <= private.brt_today()
    and (a.ends_on is null or a.ends_on >= private.brt_today())
$$;
revoke execute on function public.my_org_permissions() from public, anon;
grant execute on function public.my_org_permissions() to authenticated;

-- ---------------------------------------------------------------------------
-- Atribuir e encerrar
-- ---------------------------------------------------------------------------
create function public.assign_org_role(
  p_member_id uuid, p_org uuid, p_role_key text, p_starts_on date, p_ends_on date default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.has_permission('roles.assign') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if p_member_id = (select auth.uid()) then
    raise exception 'Ninguém atribui função a si mesmo; peça a outra pessoa' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.members where id = p_member_id and status = 'active') then
    raise exception 'Integrante inválido ou inativo' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.user_role_assignments a
    where a.member_id = p_member_id and a.organization_id = p_org and a.role_key = p_role_key
      and a.revoked_at is null
      and daterange(a.starts_on, coalesce(a.ends_on, 'infinity'::date), '[]')
          && daterange(p_starts_on, coalesce(p_ends_on, 'infinity'::date), '[]')
  ) then
    raise exception 'Esta pessoa já tem esta função no período' using errcode = 'check_violation';
  end if;
  insert into public.user_role_assignments (member_id, organization_id, role_key, starts_on, ends_on, created_by)
  values (p_member_id, p_org, p_role_key, p_starts_on, p_ends_on, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Sem data: encerra agora (deixa de valer na hora). Com data futura: vale até
-- aquele dia. Atribuição de mandato se encerra pelo mandato.
create function public.end_org_role(p_assignment_id uuid, p_ends_on date default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row public.user_role_assignments;
  v_today date := private.brt_today();
begin
  if not private.has_permission('roles.assign') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.user_role_assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'Atribuição não encontrada' using errcode = 'no_data_found';
  end if;
  if v_row.mandate_id is not null then
    raise exception 'Esta função vem de um mandato; encerre o mandato' using errcode = 'check_violation';
  end if;
  if v_row.revoked_at is not null or (v_row.ends_on is not null and v_row.ends_on < v_today) then
    raise exception 'Atribuição já encerrada' using errcode = 'check_violation';
  end if;
  if p_ends_on is not null and p_ends_on < v_today then
    raise exception 'A data final não pode ser no passado' using errcode = 'check_violation';
  end if;
  if p_ends_on is null then
    update public.user_role_assignments
       set ends_on = greatest(v_today, v_row.starts_on), revoked_at = now()
     where id = p_assignment_id;
  else
    update public.user_role_assignments
       set ends_on = greatest(p_ends_on, v_row.starts_on)
     where id = p_assignment_id;
  end if;
end;
$$;

revoke execute on function public.assign_org_role(uuid, uuid, text, date, date), public.end_org_role(uuid, date)
  from public, anon;
grant execute on function public.assign_org_role(uuid, uuid, text, date, date), public.end_org_role(uuid, date)
  to authenticated;

-- Leitura: integrantes veem as funções e quem as ocupa (como a composição da
-- diretoria); só a administração escreve, pelas funções acima.
grant select on public.org_roles, public.org_role_permissions, public.user_role_assignments to authenticated;
create policy org_roles_select on public.org_roles
  for select to authenticated using ((select private.is_active_member()));
create policy org_role_permissions_select on public.org_role_permissions
  for select to authenticated using ((select private.is_active_member()));
create policy user_role_assignments_select on public.user_role_assignments
  for select to authenticated using ((select private.is_active_member()));

-- ---------------------------------------------------------------------------
-- Mandato concede a função
-- ---------------------------------------------------------------------------
alter table public.mandates add column role_key text references public.org_roles (key) on delete restrict;
grant insert (role_key) on public.mandates to authenticated;

create function private.mandate_grants_role() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.role_key is not null and new.member_id is not null then
      insert into public.user_role_assignments
        (member_id, organization_id, role_key, starts_on, ends_on, mandate_id, created_by)
      values (new.member_id, new.organization_id, new.role_key, new.starts_on, new.ends_on, new.id, new.created_by);
    end if;
  elsif new.ends_on is distinct from old.ends_on then
    update public.user_role_assignments set ends_on = new.ends_on where mandate_id = new.id;
  end if;
  return null;
end;
$$;
create trigger mandates_grant_role after insert or update on public.mandates
  for each row execute function private.mandate_grants_role();

-- ---------------------------------------------------------------------------
-- Governança e razão passam a checar por organização
-- ---------------------------------------------------------------------------
create function private.transition_checklist_org(p_checklist_id uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$ select organization_id from public.transition_checklists where id = p_checklist_id $$;
revoke execute on function private.transition_checklist_org(uuid) from public, anon;
grant execute on function private.transition_checklist_org(uuid) to authenticated, service_role;

drop policy governance_bodies_insert on public.governance_bodies;
drop policy governance_bodies_update on public.governance_bodies;
create policy governance_bodies_insert on public.governance_bodies
  for insert to authenticated
  with check ((select private.has_org_permission('governance.manage', organization_id)) and created_by = (select auth.uid()));
create policy governance_bodies_update on public.governance_bodies
  for update to authenticated
  using ((select private.has_org_permission('governance.manage', organization_id)))
  with check ((select private.has_org_permission('governance.manage', organization_id)));

drop policy mandates_insert on public.mandates;
drop policy mandates_update on public.mandates;
create policy mandates_insert on public.mandates
  for insert to authenticated
  with check ((select private.has_org_permission('governance.manage', organization_id)) and created_by = (select auth.uid()));
create policy mandates_update on public.mandates
  for update to authenticated
  using ((select private.has_org_permission('governance.manage', organization_id)))
  with check ((select private.has_org_permission('governance.manage', organization_id)));

drop policy transition_checklists_select on public.transition_checklists;
drop policy transition_checklists_insert on public.transition_checklists;
create policy transition_checklists_select on public.transition_checklists
  for select to authenticated
  using ((select private.has_org_permission('governance.view', organization_id))
         or (select private.has_org_permission('governance.manage', organization_id)));
create policy transition_checklists_insert on public.transition_checklists
  for insert to authenticated
  with check ((select private.has_org_permission('governance.manage', organization_id)) and created_by = (select auth.uid()));

drop policy transition_items_select on public.transition_items;
drop policy transition_items_insert on public.transition_items;
drop policy transition_items_update on public.transition_items;
drop policy transition_items_delete on public.transition_items;
create policy transition_items_select on public.transition_items
  for select to authenticated
  using ((select private.has_org_permission('governance.view', private.transition_checklist_org(checklist_id)))
         or (select private.has_org_permission('governance.manage', private.transition_checklist_org(checklist_id))));
create policy transition_items_insert on public.transition_items
  for insert to authenticated
  with check ((select private.has_org_permission('governance.manage', private.transition_checklist_org(checklist_id))));
create policy transition_items_update on public.transition_items
  for update to authenticated
  using ((select private.has_org_permission('governance.manage', private.transition_checklist_org(checklist_id))) and signed_at is null)
  with check ((select private.has_org_permission('governance.manage', private.transition_checklist_org(checklist_id))) and signed_at is null);
create policy transition_items_delete on public.transition_items
  for delete to authenticated
  using ((select private.has_org_permission('governance.manage', private.transition_checklist_org(checklist_id))) and signed_at is null);

drop policy chart_of_accounts_select on public.chart_of_accounts;
drop policy chart_of_accounts_insert on public.chart_of_accounts;
drop policy chart_of_accounts_update on public.chart_of_accounts;
create policy chart_of_accounts_select on public.chart_of_accounts
  for select to authenticated using ((select private.can_read_ledger(organization_id)));
create policy chart_of_accounts_insert on public.chart_of_accounts
  for insert to authenticated with check ((select private.has_org_permission('finance.ledger_confirm', organization_id)));
create policy chart_of_accounts_update on public.chart_of_accounts
  for update to authenticated
  using ((select private.has_org_permission('finance.ledger_confirm', organization_id)))
  with check ((select private.has_org_permission('finance.ledger_confirm', organization_id)));

drop policy financial_categories_select on public.financial_categories;
drop policy financial_categories_insert on public.financial_categories;
drop policy financial_categories_update on public.financial_categories;
create policy financial_categories_select on public.financial_categories
  for select to authenticated using ((select private.can_read_ledger(organization_id)));
create policy financial_categories_insert on public.financial_categories
  for insert to authenticated with check ((select private.has_org_permission('finance.ledger_confirm', organization_id)));
create policy financial_categories_update on public.financial_categories
  for update to authenticated
  using ((select private.has_org_permission('finance.ledger_confirm', organization_id)))
  with check ((select private.has_org_permission('finance.ledger_confirm', organization_id)));

drop policy financial_transactions_select on public.financial_transactions;
drop policy journal_entries_select on public.journal_entries;
drop policy journal_lines_select on public.journal_lines;
drop policy financial_documents_select on public.financial_documents;
create policy financial_transactions_select on public.financial_transactions
  for select to authenticated using ((select private.can_read_ledger(organization_id)));
create policy journal_entries_select on public.journal_entries
  for select to authenticated using ((select private.can_read_ledger(organization_id)));
create policy journal_lines_select on public.journal_lines
  for select to authenticated using ((select private.can_read_ledger(organization_id)));
create policy financial_documents_select on public.financial_documents
  for select to authenticated using ((select private.can_read_ledger(organization_id)));

-- Funções do razão e da transição: mesma regra de antes, agora por organização.
create or replace function public.sign_transition_item(p_item_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_item public.transition_items;
begin
  select * into v_item from public.transition_items where id = p_item_id for update;
  if not found then
    raise exception 'Item não encontrado' using errcode = 'no_data_found';
  end if;
  if not private.has_org_permission('governance.manage',
       (select organization_id from public.transition_checklists where id = v_item.checklist_id)) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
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

create or replace function public.complete_transition(p_checklist_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_list public.transition_checklists;
  v_total integer;
  v_open integer;
begin
  select * into v_list from public.transition_checklists where id = p_checklist_id for update;
  if not found then
    raise exception 'Transição não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.has_org_permission('governance.approve_transition', v_list.organization_id) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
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

create or replace function public.fin_create_transaction(
  p_org uuid,
  p_kind text,
  p_amount_cents bigint,
  p_occurred_on date,
  p_category_id uuid,
  p_description text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.has_org_permission('finance.ledger_create', p_org) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.organizations where id = p_org and status = 'ativa') then
    raise exception 'Organização inválida ou inativa' using errcode = 'check_violation';
  end if;
  insert into public.financial_transactions
    (organization_id, kind, amount_cents, occurred_on, category_id, description, created_by)
  values (p_org, p_kind, p_amount_cents, p_occurred_on, p_category_id, p_description, (select auth.uid()))
  returning id into v_id;
  perform private.log_audit('create', 'financial_transactions', v_id::text,
    jsonb_build_object('organization_id', p_org, 'kind', p_kind, 'amount_cents', p_amount_cents));
  return v_id;
end;
$$;

create or replace function public.fin_confirm_transaction(
  p_id uuid,
  p_debit_account uuid,
  p_credit_account uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_tx public.financial_transactions;
  v_entry uuid;
begin
  select * into v_tx from public.financial_transactions where id = p_id for update;
  if not found then
    raise exception 'Transação não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.has_org_permission('finance.ledger_confirm', v_tx.organization_id) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if v_tx.status <> 'pendente' then
    raise exception 'Só transação pendente pode ser confirmada' using errcode = 'check_violation';
  end if;
  if v_tx.created_by is not distinct from (select auth.uid()) then
    raise exception 'Quem criou a transação não pode confirmá-la' using errcode = 'check_violation';
  end if;
  if p_debit_account = p_credit_account then
    raise exception 'Débito e crédito precisam de contas diferentes' using errcode = 'check_violation';
  end if;

  v_entry := private.post_journal_entry(
    v_tx.organization_id, v_tx.occurred_on, v_tx.description,
    jsonb_build_array(
      jsonb_build_object('account_id', p_debit_account, 'side', 'D', 'amount_cents', v_tx.amount_cents),
      jsonb_build_object('account_id', p_credit_account, 'side', 'C', 'amount_cents', v_tx.amount_cents)),
    v_tx.id, null);

  update public.financial_transactions
     set status = 'confirmada', confirmed_by = (select auth.uid()), confirmed_at = now(),
         journal_entry_id = v_entry
   where id = p_id;
  perform private.log_audit('confirm', 'financial_transactions', p_id::text,
    jsonb_build_object('organization_id', v_tx.organization_id, 'journal_entry_id', v_entry,
                       'amount_cents', v_tx.amount_cents));
  return v_entry;
end;
$$;

create or replace function public.fin_reverse_transaction(p_id uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_tx public.financial_transactions;
  v_entry uuid;
  v_lines jsonb;
begin
  select * into v_tx from public.financial_transactions where id = p_id for update;
  if not found then
    raise exception 'Transação não encontrada' using errcode = 'no_data_found';
  end if;
  if not private.has_org_permission('finance.ledger_confirm', v_tx.organization_id) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  if v_tx.status not in ('confirmada', 'conciliada', 'divergente') then
    raise exception 'Só transação confirmada pode ser estornada' using errcode = 'check_violation';
  end if;

  select jsonb_agg(jsonb_build_object(
           'account_id', account_id,
           'side', case side when 'D' then 'C' else 'D' end,
           'amount_cents', amount_cents))
    into v_lines
    from public.journal_lines where entry_id = v_tx.journal_entry_id;

  v_entry := private.post_journal_entry(
    v_tx.organization_id, private.brt_today(), 'Estorno: ' || v_tx.description,
    v_lines, v_tx.id, v_tx.journal_entry_id);

  update public.financial_transactions set status = 'estornada' where id = p_id;
  perform private.log_audit('reverse', 'financial_transactions', p_id::text,
    jsonb_build_object('organization_id', v_tx.organization_id, 'journal_entry_id', v_entry));
  return v_entry;
end;
$$;

create or replace function public.fin_account_balances(p_org uuid)
returns table (
  account_id uuid, code text, name text, type text,
  debit_cents bigint, credit_cents bigint, balance_cents bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.can_read_ledger(p_org) then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  return query
    select a.id, a.code, a.name, a.type,
           coalesce(sum(l.amount_cents) filter (where l.side = 'D'), 0)::bigint,
           coalesce(sum(l.amount_cents) filter (where l.side = 'C'), 0)::bigint,
           ((coalesce(sum(l.amount_cents) filter (where l.side = 'D'), 0)
             - coalesce(sum(l.amount_cents) filter (where l.side = 'C'), 0))
             * case when a.type in ('ativo', 'despesa') then 1 else -1 end)::bigint
    from public.chart_of_accounts a
    left join public.journal_lines l on l.account_id = a.id
    where a.organization_id = p_org
    group by a.id, a.code, a.name, a.type
    order by a.code;
end;
$$;

-- A versão sem organização não é mais usada.
drop function private.can_read_ledger();

-- Decisão da diretoria (26/11/2026): a República não tem CNPJ próprio. Fica só
-- com o razão contábil; sem conta em provedor de pagamento.
update public.organization_legal
   set legal_status = 'sem_cnpj'
 where organization_id = '00000000-0000-4000-8000-000000000001' and legal_status = 'a_definir';
