-- Núcleo do razão: plano de contas, transações financeiras e partidas dobradas.
--
-- Regras
--   * valores em centavos (inteiros); nunca ponto flutuante;
--   * todo lançamento (`journal_entries`) tem linhas (`journal_lines`) de débito
--     e crédito que fecham a zero, conferidas por função e por gatilho adiado;
--   * lançamento confirmado não se altera nem se apaga: correção é um novo
--     lançamento compensatório ligado por `reverses_id`;
--   * a transação de negócio (`financial_transactions`) nasce `pendente` e só
--     entra no saldo quando confirmada, e quem confirma não é quem criou;
--   * tudo pertence a uma organização, por chave estrangeira composta: conta,
--     categoria e transação de uma entidade nunca se misturam com as de outra.
--
-- O plano de contas inicial é uma proposta simples e deve ser revisado por um
-- contador antes do uso real.
--
-- Estado desta etapa: sem telas, sem provedor de pagamento e sem migração dos
-- livros antigos (caixinha e Associação), que seguem funcionando como estão.

insert into public.permissions (key, description) values
  ('finance.ledger_create', 'Criar transações financeiras pendentes'),
  ('finance.ledger_confirm', 'Confirmar e estornar transações financeiras');
insert into public.role_permissions (role, permission) values
  ('administrador', 'finance.ledger_create'),
  ('administrador', 'finance.ledger_confirm');

create function private.can_read_ledger() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_permission('finance.write')
      or private.has_permission('finance.ledger_create')
      or private.has_permission('finance.ledger_confirm')
$$;
revoke execute on function private.can_read_ledger() from public, anon;
grant execute on function private.can_read_ledger() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Plano de contas e categorias
-- ---------------------------------------------------------------------------
create table public.chart_of_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null check (code ~ '^[0-9]+(\.[0-9]+)*$' and char_length(code) <= 20),
  name text not null check (char_length(btrim(name)) between 3 and 80),
  type text not null check (type in ('ativo', 'passivo', 'patrimonio', 'receita', 'despesa')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (id, organization_id)
);
alter table public.chart_of_accounts enable row level security;

create table public.financial_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  kind text not null check (kind in ('receita', 'despesa')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);
alter table public.financial_categories enable row level security;

create function private.seed_chart_of_accounts(p_org uuid) returns void
language sql
set search_path = ''
as $$
  insert into public.chart_of_accounts (organization_id, code, name, type) values
    (p_org, '1.1', 'Caixa e bancos', 'ativo'),
    (p_org, '1.2', 'Valores a receber', 'ativo'),
    (p_org, '2.1', 'Recursos de terceiros (caixinhas)', 'passivo'),
    (p_org, '2.2', 'Contas a pagar', 'passivo'),
    (p_org, '3.1', 'Patrimônio social', 'patrimonio'),
    (p_org, '4.1', 'Contribuições e mensalidades', 'receita'),
    (p_org, '4.2', 'Vendas', 'receita'),
    (p_org, '5.1', 'Despesas gerais', 'despesa'),
    (p_org, '5.2', 'Tarifas financeiras', 'despesa')
  on conflict do nothing;
$$;
select private.seed_chart_of_accounts(id) from public.organizations;

insert into public.financial_categories (organization_id, name, kind)
select o.id, c.name, c.kind
from public.organizations o
cross join (values
  ('Mensalidade', 'receita'), ('Contribuição', 'receita'), ('Venda', 'receita'),
  ('Despesa geral', 'despesa'), ('Tarifa', 'despesa')
) as c (name, kind);

-- ---------------------------------------------------------------------------
-- Lançamentos contábeis (imutáveis)
-- ---------------------------------------------------------------------------
create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  kind text not null check (kind in
    ('contribuicao', 'despesa', 'taxa', 'transferencia_interna', 'estorno', 'devolucao')),
  status text not null default 'pendente' check (status in
    ('pendente', 'confirmada', 'conciliada', 'divergente', 'estornada')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000000),
  occurred_on date not null,
  category_id uuid,
  description text not null check (char_length(btrim(description)) between 3 and 200),
  journal_entry_id uuid,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  confirmed_by uuid references public.members (id) on delete set null,
  confirmed_at timestamptz,
  unique (id, organization_id),
  constraint financial_transactions_category_fk foreign key (category_id, organization_id)
    references public.financial_categories (id, organization_id) on delete restrict,
  constraint financial_transactions_confirmed_consistent check (
    (status = 'pendente') = (confirmed_at is null)
  )
);
create index financial_transactions_org_idx
  on public.financial_transactions (organization_id, occurred_on desc);
alter table public.financial_transactions enable row level security;

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  transaction_id uuid,
  entry_date date not null,
  description text not null check (char_length(btrim(description)) between 3 and 200),
  reverses_id uuid unique references public.journal_entries (id) on delete restrict,
  txid bigint not null default txid_current(),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  constraint journal_entries_tx_fk foreign key (transaction_id, organization_id)
    references public.financial_transactions (id, organization_id) on delete restrict
);
create index journal_entries_org_idx on public.journal_entries (organization_id, entry_date desc);
alter table public.journal_entries enable row level security;

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  organization_id uuid not null,
  account_id uuid not null,
  side text not null check (side in ('D', 'C')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000000),
  constraint journal_lines_entry_fk foreign key (entry_id, organization_id)
    references public.journal_entries (id, organization_id) on delete restrict,
  constraint journal_lines_account_fk foreign key (account_id, organization_id)
    references public.chart_of_accounts (id, organization_id) on delete restrict
);
create index journal_lines_entry_idx on public.journal_lines (entry_id);
create index journal_lines_account_idx on public.journal_lines (account_id);
alter table public.journal_lines enable row level security;

alter table public.financial_transactions
  add constraint financial_transactions_entry_fk foreign key (journal_entry_id, organization_id)
    references public.journal_entries (id, organization_id) on delete restrict
    deferrable initially deferred;

-- Entradas e linhas não se alteram nem se apagam. Única exceção: `created_by`
-- vira nulo quando a conta de quem lançou é excluída (LGPD).
create function private.journal_immutable() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'journal_entries' then
    if (to_jsonb(new) ->> 'created_by') is null
       and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
      return new;
    end if;
  end if;
  raise exception 'Lançamentos contábeis são imutáveis; corrija com um lançamento compensatório'
    using errcode = 'restrict_violation';
end;
$$;
create trigger journal_entries_immutable before update or delete on public.journal_entries
  for each row execute function private.journal_immutable();
create trigger journal_lines_immutable before update or delete on public.journal_lines
  for each row execute function private.journal_immutable();
create trigger journal_entries_no_truncate before truncate on public.journal_entries
  for each statement execute function private.forbid_change();
create trigger journal_lines_no_truncate before truncate on public.journal_lines
  for each statement execute function private.forbid_change();

-- Linhas só entram na mesma transação em que o lançamento nasceu; depois disso
-- o lançamento está fechado.
create function private.journal_lines_open() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_txid bigint;
begin
  select txid into v_txid from public.journal_entries where id = new.entry_id;
  if v_txid is distinct from txid_current() then
    raise exception 'Lançamento fechado: não aceita novas linhas'
      using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;
create trigger journal_lines_open before insert on public.journal_lines
  for each row execute function private.journal_lines_open();

-- Partida dobrada: débitos = créditos e ao menos duas linhas, conferidos no
-- fim da transação mesmo que alguém insira por outro caminho.
create function private.journal_balanced() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_debit bigint; v_credit bigint; v_count integer;
begin
  select coalesce(sum(amount_cents) filter (where side = 'D'), 0),
         coalesce(sum(amount_cents) filter (where side = 'C'), 0),
         count(*)
    into v_debit, v_credit, v_count
    from public.journal_lines where entry_id = new.entry_id;
  if v_count < 2 or v_debit <> v_credit then
    raise exception 'Lançamento desbalanceado: débitos e créditos devem fechar'
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;
create constraint trigger journal_lines_balanced
  after insert on public.journal_lines
  deferrable initially deferred
  for each row execute function private.journal_balanced();

-- ---------------------------------------------------------------------------
-- Operações
-- ---------------------------------------------------------------------------
-- Cria o lançamento e as linhas. `p_lines` é uma lista de
-- {"account_id": uuid, "side": "D"|"C", "amount_cents": n}. Só o servidor de
-- banco chama; as funções públicas abaixo conferem as permissões antes.
create function private.post_journal_entry(
  p_org uuid,
  p_date date,
  p_description text,
  p_lines jsonb,
  p_transaction_id uuid default null,
  p_reverses_id uuid default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_debit bigint;
  v_credit bigint;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'Informe ao menos duas linhas' using errcode = 'check_violation';
  end if;
  select coalesce(sum((l ->> 'amount_cents')::bigint) filter (where l ->> 'side' = 'D'), 0),
         coalesce(sum((l ->> 'amount_cents')::bigint) filter (where l ->> 'side' = 'C'), 0)
    into v_debit, v_credit
    from jsonb_array_elements(p_lines) l;
  if v_debit <> v_credit then
    raise exception 'Lançamento desbalanceado: débitos e créditos devem fechar'
      using errcode = 'check_violation';
  end if;

  insert into public.journal_entries
    (organization_id, transaction_id, entry_date, description, reverses_id, created_by)
  values (p_org, p_transaction_id, p_date, p_description, p_reverses_id, (select auth.uid()))
  returning id into v_id;

  insert into public.journal_lines (entry_id, organization_id, account_id, side, amount_cents)
  select v_id, p_org, (l ->> 'account_id')::uuid, l ->> 'side', (l ->> 'amount_cents')::bigint
    from jsonb_array_elements(p_lines) l;
  return v_id;
end;
$$;
revoke execute on function private.post_journal_entry(uuid, date, text, jsonb, uuid, uuid)
  from public, anon, authenticated;

create function public.fin_create_transaction(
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
  if not private.has_permission('finance.ledger_create') then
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

-- Confirma: gera o lançamento (débito e crédito do mesmo valor) e muda o status.
-- Quem confirma não é quem criou.
create function public.fin_confirm_transaction(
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
  if not private.has_permission('finance.ledger_confirm') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_tx from public.financial_transactions where id = p_id for update;
  if not found then
    raise exception 'Transação não encontrada' using errcode = 'no_data_found';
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

-- Estorna: novo lançamento com os lados trocados, ligado ao original.
create function public.fin_reverse_transaction(p_id uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_tx public.financial_transactions;
  v_entry uuid;
  v_lines jsonb;
begin
  if not private.has_permission('finance.ledger_confirm') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_tx from public.financial_transactions where id = p_id for update;
  if not found then
    raise exception 'Transação não encontrada' using errcode = 'no_data_found';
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

-- Saldos por conta. Só entra o que está confirmado: pendente não tem lançamento.
create function public.fin_account_balances(p_org uuid)
returns table (
  account_id uuid, code text, name text, type text,
  debit_cents bigint, credit_cents bigint, balance_cents bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.can_read_ledger() then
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

revoke execute on function
  public.fin_create_transaction(uuid, text, bigint, date, uuid, text),
  public.fin_confirm_transaction(uuid, uuid, uuid),
  public.fin_reverse_transaction(uuid),
  public.fin_account_balances(uuid)
  from public, anon;
grant execute on function
  public.fin_create_transaction(uuid, text, bigint, date, uuid, text),
  public.fin_confirm_transaction(uuid, uuid, uuid),
  public.fin_reverse_transaction(uuid),
  public.fin_account_balances(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Acesso: leitura para quem trabalha com o financeiro; escrita só pelas funções.
-- ---------------------------------------------------------------------------
grant select on public.chart_of_accounts, public.financial_categories,
  public.financial_transactions, public.journal_entries, public.journal_lines to authenticated;
grant insert (organization_id, code, name, type) on public.chart_of_accounts to authenticated;
grant update (name, is_active) on public.chart_of_accounts to authenticated;
grant insert (organization_id, name, kind) on public.financial_categories to authenticated;
grant update (name, is_active) on public.financial_categories to authenticated;

create policy chart_of_accounts_select on public.chart_of_accounts
  for select to authenticated using ((select private.can_read_ledger()));
create policy chart_of_accounts_insert on public.chart_of_accounts
  for insert to authenticated with check ((select private.has_permission('finance.ledger_confirm')));
create policy chart_of_accounts_update on public.chart_of_accounts
  for update to authenticated
  using ((select private.has_permission('finance.ledger_confirm')))
  with check ((select private.has_permission('finance.ledger_confirm')));

create policy financial_categories_select on public.financial_categories
  for select to authenticated using ((select private.can_read_ledger()));
create policy financial_categories_insert on public.financial_categories
  for insert to authenticated with check ((select private.has_permission('finance.ledger_confirm')));
create policy financial_categories_update on public.financial_categories
  for update to authenticated
  using ((select private.has_permission('finance.ledger_confirm')))
  with check ((select private.has_permission('finance.ledger_confirm')));

create policy financial_transactions_select on public.financial_transactions
  for select to authenticated using ((select private.can_read_ledger()));
create policy journal_entries_select on public.journal_entries
  for select to authenticated using ((select private.can_read_ledger()));
create policy journal_lines_select on public.journal_lines
  for select to authenticated using ((select private.can_read_ledger()));

-- Comprovantes: bucket privado, sem política de storage (só o servidor lê e grava).
create table public.financial_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  transaction_id uuid not null,
  storage_path text not null check (char_length(storage_path) <= 300),
  mime_type text not null check (mime_type in ('application/pdf', 'image/webp', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  uploaded_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint financial_documents_tx_fk foreign key (transaction_id, organization_id)
    references public.financial_transactions (id, organization_id) on delete restrict
);
create index financial_documents_tx_idx on public.financial_documents (transaction_id);
alter table public.financial_documents enable row level security;
grant select on public.financial_documents to authenticated;
create policy financial_documents_select on public.financial_documents
  for select to authenticated using ((select private.can_read_ledger()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('finance-docs', 'finance-docs', false, 5242880,
   array['application/pdf', 'image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
