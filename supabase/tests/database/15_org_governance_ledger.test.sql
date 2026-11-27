-- Etapa 2a: organizações, governança e núcleo do razão (partidas dobradas).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(67);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'admin1@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'admin2@example.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'titular@example.test'),
  ('00000000-0000-0000-0000-0000000000b4', 'mod@example.test'),
  ('00000000-0000-0000-0000-0000000000b5', 'comum@example.test');
select private.create_member('00000000-0000-0000-0000-0000000000b1', 'ex_morador', false, 'administrador', 'Admin Um', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000b2', 'ex_morador', false, 'administrador', 'Admin Dois', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000b3', 'ex_morador', false, 'membro', 'Titular Tres', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000b4', 'atual_morador', false, 'moderador', 'Moderador Quatro', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000b5', 'agregado', false, 'membro', 'Comum Cinco', null, null);

create function public.t_login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
grant execute on function public.t_login(uuid) to authenticated;
grant usage on schema extensions to anon, authenticated;
grant execute on all functions in schema extensions to anon, authenticated;

create temp table ctx (k text primary key, v uuid);
grant all on ctx to authenticated;

-- ---------------------------------------------------------------------------
-- Organizações
-- ---------------------------------------------------------------------------
select is((select count(*) from public.organizations), 2::bigint, 'República e Associação existem');
select is((select string_agg(legal_status, ',' order by organization_id) from public.organization_legal), 'sem_cnpj,a_definir',
  'República registrada sem CNPJ; Associação a definir (nada de CNPJ suposto)');

set local role anon;
select throws_ok($$select * from public.organizations$$, '42501', null, 'visitante não lê organizações');
reset role;

select public.t_login('00000000-0000-0000-0000-0000000000b5');
select is((select count(*) from public.organizations), 2::bigint, 'integrante vê as entidades');
select is((select count(*) from public.organization_legal), 0::bigint, 'integrante não lê dados jurídicos');
update public.organizations set name = 'Nome trocado por comum' where slug = 'republica';
reset role;
select is((select name from public.organizations where slug = 'republica'), 'República Paidabartira',
  'integrante não altera organização');

select public.t_login('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$update public.organization_legal set legal_status = 'sem_cnpj',
  updated_by = '00000000-0000-0000-0000-0000000000b1' where organization_id = '00000000-0000-4000-8000-000000000001'$$,
  'administrador declara que a República não tem CNPJ');
select throws_ok($$update public.organization_legal set legal_status = 'com_cnpj',
  updated_by = '00000000-0000-0000-0000-0000000000b1' where organization_id = '00000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'com CNPJ exige o número');
select throws_ok($$update public.organization_legal set cnpj = '11222333000181',
  updated_by = '00000000-0000-0000-0000-0000000000b1' where organization_id = '00000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'sem CNPJ não guarda número');
select lives_ok($$update public.organization_legal set legal_status = 'com_cnpj', cnpj = '11222333000181',
  updated_by = '00000000-0000-0000-0000-0000000000b1' where organization_id = '00000000-0000-4000-8000-000000000002'$$,
  'Associação com CNPJ válido');
select throws_ok($$update public.organization_legal set cnpj = '123',
  updated_by = '00000000-0000-0000-0000-0000000000b1' where organization_id = '00000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'CNPJ precisa ter 14 dígitos');
reset role;
select is((select count(*) from public.audit_logs where entity = 'organization_legal' and details::text like '%11222333000181%'),
  0::bigint, 'auditoria não guarda o CNPJ');
select is((select count(*) from public.audit_logs where entity = 'organization_legal' and actor_id is not null), 2::bigint,
  'mudanças jurídicas ficam auditadas');

-- ---------------------------------------------------------------------------
-- Governança
-- ---------------------------------------------------------------------------
select public.t_login('00000000-0000-0000-0000-0000000000b5');
select throws_ok($$insert into public.governance_bodies (organization_id, name, kind, created_by)
  values ('00000000-0000-4000-8000-000000000002', 'Diretoria', 'diretoria', '00000000-0000-0000-0000-0000000000b5')$$,
  '42501', null, 'integrante comum não cria órgão');
select public.t_login('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$insert into public.governance_bodies (organization_id, name, kind, created_by)
  values ('00000000-0000-4000-8000-000000000002', 'Diretoria', 'diretoria', '00000000-0000-0000-0000-0000000000b1')$$,
  'administrador cria órgão');
insert into ctx select 'body', id from public.governance_bodies where name = 'Diretoria';
select lives_ok($$insert into public.mandates (organization_id, body_id, member_id, office, starts_on, created_by)
  select '00000000-0000-4000-8000-000000000002', v, '00000000-0000-0000-0000-0000000000b3', 'Presidente',
         '2026-01-01', '00000000-0000-0000-0000-0000000000b1' from ctx where k = 'body'$$,
  'registra mandato de presidente');
select throws_ok($$insert into public.mandates (organization_id, body_id, member_id, office, starts_on, created_by)
  select '00000000-0000-4000-8000-000000000002', v, '00000000-0000-0000-0000-0000000000b5', 'presidente',
         '2026-03-01', '00000000-0000-0000-0000-0000000000b1' from ctx where k = 'body'$$,
  '23514', null, 'cargo com titular no período não aceita outro');
select throws_ok($$insert into public.mandates (organization_id, body_id, member_id, office, starts_on, ends_on, created_by)
  select '00000000-0000-4000-8000-000000000002', v, '00000000-0000-0000-0000-0000000000b5', 'Tesoureiro',
         '2026-05-01', '2026-04-01', '00000000-0000-0000-0000-0000000000b1' from ctx where k = 'body'$$,
  '23514', null, 'fim do mandato não pode ser antes do início');
select throws_ok($$insert into public.mandates (organization_id, body_id, member_id, office, starts_on, created_by)
  select '00000000-0000-4000-8000-000000000001', v, '00000000-0000-0000-0000-0000000000b5', 'Tesoureiro',
         '2026-05-01', '00000000-0000-0000-0000-0000000000b1' from ctx where k = 'body'$$,
  '23503', null, 'mandato não aponta para órgão de outra organização');
select lives_ok($$update public.mandates set ends_on = '2026-06-30' where office = 'Presidente'$$,
  'encerra o mandato com a data final');
select lives_ok($$insert into public.mandates (organization_id, body_id, member_id, office, starts_on, created_by)
  select '00000000-0000-4000-8000-000000000002', v, '00000000-0000-0000-0000-0000000000b5', 'Presidente',
         '2026-07-01', '00000000-0000-0000-0000-0000000000b1' from ctx where k = 'body'$$,
  'novo titular depois do fim do anterior');
select throws_ok($$delete from public.mandates$$, '42501', null, 'ninguém apaga mandato pela aplicação');
reset role;
select throws_ok($$delete from public.mandates$$, '23001', null, 'nem o banco apaga mandato');
select throws_ok($$update public.mandates set office = 'Vice' where office = 'Presidente'$$, '23001', null,
  'mandato não se reescreve');
select lives_ok($$delete from public.members where id = '00000000-0000-0000-0000-0000000000b3'$$,
  'conta excluída (LGPD) não é barrada pelo mandato');
select is((select count(*) from public.mandates where member_id is null), 1::bigint,
  'o histórico do cargo fica, sem a pessoa');

select public.t_login('00000000-0000-0000-0000-0000000000b5');
select is((select count(*) from public.mandates), 2::bigint, 'integrante vê a composição da diretoria');
select is((select count(*) from public.transition_checklists), 0::bigint, 'integrante não vê transições');

select public.t_login('00000000-0000-0000-0000-0000000000b1');
insert into public.transition_checklists (organization_id, title, created_by)
  values ('00000000-0000-4000-8000-000000000002', 'Transição 2026', '00000000-0000-0000-0000-0000000000b1');
insert into ctx select 'list', id from public.transition_checklists;
insert into public.transition_items (checklist_id, position, description)
  select v, 1, 'Entregar as chaves do cofre' from ctx where k = 'list';
insert into ctx select 'item', id from public.transition_items;
select throws_ok($$select public.complete_transition(v) from ctx where k = 'list'$$, '23514', null,
  'transição com item sem assinatura não conclui');
select lives_ok($$select public.sign_transition_item(v) from ctx where k = 'item'$$, 'administrador assina o item');
select throws_ok($$select public.sign_transition_item(v) from ctx where k = 'item'$$, '23514', null,
  'item não é assinado duas vezes');
select throws_ok($$select public.complete_transition(v) from ctx where k = 'list'$$, '23514', null,
  'quem abriu a transição não a conclui');
select public.t_login('00000000-0000-0000-0000-0000000000b4');
select throws_ok($$select public.sign_transition_item(v) from ctx where k = 'item'$$, '42501', null,
  'moderador não assina item de transição');
select throws_ok($$select public.complete_transition(v) from ctx where k = 'list'$$, '42501', null,
  'moderador não conclui transição');
select public.t_login('00000000-0000-0000-0000-0000000000b2');
select lives_ok($$select public.complete_transition(v) from ctx where k = 'list'$$,
  'outro administrador conclui a transição');
select throws_ok($$insert into public.transition_items (checklist_id, position, description)
  select v, 2, 'Item depois de concluir' from ctx where k = 'list'$$, '23001', null,
  'transição concluída não aceita novos itens');
reset role;

-- ---------------------------------------------------------------------------
-- Razão
-- ---------------------------------------------------------------------------
select is((select count(*) from public.chart_of_accounts), 18::bigint, 'plano de contas inicial para as duas entidades');

insert into ctx select 'caixa1', id from public.chart_of_accounts where code = '1.1' and organization_id = '00000000-0000-4000-8000-000000000001';
insert into ctx select 'receita1', id from public.chart_of_accounts where code = '4.1' and organization_id = '00000000-0000-4000-8000-000000000001';
insert into ctx select 'caixa2', id from public.chart_of_accounts where code = '1.1' and organization_id = '00000000-0000-4000-8000-000000000002';

select public.t_login('00000000-0000-0000-0000-0000000000b5');
select throws_ok($$select public.fin_create_transaction('00000000-0000-4000-8000-000000000001', 'contribuicao', 10000, '2026-11-01', null, 'Contribuição de teste')$$,
  '42501', null, 'integrante comum não cria transação');
select throws_ok($$select * from public.fin_account_balances('00000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'integrante comum não lê saldos');
select is((select count(*) from public.journal_entries), 0::bigint, 'integrante comum não lê lançamentos');
select public.t_login('00000000-0000-0000-0000-0000000000b4');
select is((select count(*) from public.financial_transactions), 0::bigint, 'moderador não lê transações');

select public.t_login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$insert into public.financial_transactions (organization_id, kind, amount_cents, occurred_on, description)
  values ('00000000-0000-4000-8000-000000000001', 'contribuicao', 100, '2026-11-01', 'Direto na tabela')$$,
  '42501', null, 'ninguém insere transação direto na tabela');
insert into ctx select 'tx', public.fin_create_transaction('00000000-0000-4000-8000-000000000001', 'contribuicao', 10000, '2026-11-01', null, 'Contribuição de teste');
select is((select status from public.financial_transactions where id = (select v from ctx where k = 'tx')), 'pendente',
  'transação nasce pendente');
select is((select balance_cents from public.fin_account_balances('00000000-0000-4000-8000-000000000001') where code = '1.1'),
  0::bigint, 'valor pendente não entra no saldo');
select throws_ok($$select public.fin_confirm_transaction(t.v, c.v, r.v) from ctx t, ctx c, ctx r
  where t.k = 'tx' and c.k = 'caixa1' and r.k = 'receita1'$$, '23514', null, 'quem criou não confirma');

select public.t_login('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$select public.fin_confirm_transaction(t.v, c.v, c.v) from ctx t, ctx c where t.k = 'tx' and c.k = 'caixa1'$$,
  '23514', null, 'débito e crédito não podem ser a mesma conta');
select throws_ok($$select public.fin_confirm_transaction(t.v, c.v, r.v) from ctx t, ctx c, ctx r
  where t.k = 'tx' and c.k = 'caixa1' and r.k = 'caixa2'$$, '23503', null,
  'conta de outra organização é recusada');
select lives_ok($$select public.fin_confirm_transaction(t.v, c.v, r.v) from ctx t, ctx c, ctx r
  where t.k = 'tx' and c.k = 'caixa1' and r.k = 'receita1'$$, 'outro administrador confirma');
select lives_ok($$set constraints all immediate$$, 'partida dobrada confere ao fim');
select is((select balance_cents from public.fin_account_balances('00000000-0000-4000-8000-000000000001') where code = '1.1'),
  10000::bigint, 'caixa sobe ao confirmar');
select is((select balance_cents from public.fin_account_balances('00000000-0000-4000-8000-000000000001') where code = '4.1'),
  10000::bigint, 'receita sobe ao confirmar');
select is((select balance_cents from public.fin_account_balances('00000000-0000-4000-8000-000000000002') where code = '1.1'),
  0::bigint, 'a outra organização não é afetada');
select throws_ok($$select public.fin_confirm_transaction(t.v, c.v, r.v) from ctx t, ctx c, ctx r
  where t.k = 'tx' and c.k = 'caixa1' and r.k = 'receita1'$$, '23514', null, 'não confirma duas vezes');

select lives_ok($$select public.fin_reverse_transaction(v) from ctx where k = 'tx'$$, 'estorna a transação confirmada');
select lives_ok($$set constraints all immediate$$, 'estorno também fecha');
select is((select balance_cents from public.fin_account_balances('00000000-0000-4000-8000-000000000001') where code = '1.1'),
  0::bigint, 'estorno devolve o caixa a zero');
select is((select status from public.financial_transactions where id = (select v from ctx where k = 'tx')), 'estornada',
  'transação fica estornada');
select throws_ok($$select public.fin_reverse_transaction(v) from ctx where k = 'tx'$$, '23514', null, 'não estorna duas vezes');
reset role;

select is((select count(*) from public.journal_entries where reverses_id is not null), 1::bigint,
  'o estorno é um novo lançamento ligado ao original');
select throws_ok($$update public.journal_lines set amount_cents = 1$$, '23001', null, 'linha de lançamento não se altera');
select throws_ok($$delete from public.journal_entries$$, '23001', null, 'lançamento não se apaga');
select throws_ok($$truncate public.journal_lines$$, '23001', null, 'razão não se esvazia');
select throws_ok($$select private.post_journal_entry('00000000-0000-4000-8000-000000000001', '2026-11-01', 'Desbalanceado',
  jsonb_build_array(jsonb_build_object('account_id', (select v from ctx where k = 'caixa1'), 'side', 'D', 'amount_cents', 100),
                    jsonb_build_object('account_id', (select v from ctx where k = 'receita1'), 'side', 'C', 'amount_cents', 99)))$$,
  '23514', null, 'função recusa lançamento desbalanceado');

create function public.t_unbalanced() returns void language plpgsql as $$
declare v_e uuid;
begin
  insert into public.journal_entries (organization_id, entry_date, description)
    values ('00000000-0000-4000-8000-000000000001', '2026-11-01', 'Direto desbalanceado') returning id into v_e;
  insert into public.journal_lines (entry_id, organization_id, account_id, side, amount_cents)
    values (v_e, '00000000-0000-4000-8000-000000000001', (select v from ctx where k = 'caixa1'), 'D', 500);
  set constraints journal_lines_balanced immediate;
end $$;
select throws_ok($$select public.t_unbalanced()$$, '23514', null, 'gatilho adiado barra lançamento desbalanceado por outro caminho');

create function public.t_closed() returns void language plpgsql as $$
declare v_e uuid;
begin
  insert into public.journal_entries (organization_id, entry_date, description, txid)
    values ('00000000-0000-4000-8000-000000000001', '2026-11-01', 'Já fechado', 1) returning id into v_e;
  insert into public.journal_lines (entry_id, organization_id, account_id, side, amount_cents)
    values (v_e, '00000000-0000-4000-8000-000000000001', (select v from ctx where k = 'caixa1'), 'D', 500);
end $$;
select throws_ok($$select public.t_closed()$$, '23001', null, 'lançamento fechado não aceita linhas novas');

select is((select count(*) from public.audit_logs where entity = 'financial_transactions'), 3::bigint,
  'criação, confirmação e estorno ficam auditados');
select is((select count(*) from public.audit_logs where entity = 'financial_transactions' and details::text ~ 'Contribuição'),
  0::bigint, 'auditoria financeira não leva texto livre');

select * from finish();
rollback;
