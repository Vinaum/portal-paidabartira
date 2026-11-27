-- Etapa 3: funções por organização.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(36);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'tesoureira@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'presidente@example.test'),
  ('00000000-0000-0000-0000-0000000000c4', 'gestor@example.test'),
  ('00000000-0000-0000-0000-0000000000c5', 'comum@example.test');
select private.create_member('00000000-0000-0000-0000-0000000000c1', 'ex_morador', false, 'administrador', 'Admin Um', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000c2', 'ex_morador', false, 'membro', 'Tesoureira Dois', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000c3', 'ex_morador', false, 'membro', 'Presidente Tres', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000c4', 'atual_morador', false, 'membro', 'Gestor Quatro', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000c5', 'agregado', false, 'membro', 'Comum Cinco', null, null);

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
-- 1 = República, 2 = Associação
insert into ctx values ('rep', '00000000-0000-4000-8000-000000000001'), ('assoc', '00000000-0000-4000-8000-000000000002');

-- Atribuir
select public.t_login('00000000-0000-0000-0000-0000000000c5');
select throws_ok($$select public.assign_org_role('00000000-0000-0000-0000-0000000000c2', (select v from ctx where k = 'assoc'), 'tesoureiro', private.brt_today())$$,
  '42501', null, 'integrante comum não atribui função');
select public.t_login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.assign_org_role('00000000-0000-0000-0000-0000000000c1', (select v from ctx where k = 'assoc'), 'tesoureiro', private.brt_today())$$,
  '23514', null, 'ninguém atribui função a si mesmo');
insert into ctx select 'a_tes', public.assign_org_role('00000000-0000-0000-0000-0000000000c2', (select v from ctx where k = 'assoc'), 'tesoureiro', private.brt_today());
select isnt((select v from ctx where k = 'a_tes'), null, 'administrador torna a pessoa tesoureira da Associação');
select throws_ok($$select public.assign_org_role('00000000-0000-0000-0000-0000000000c2', (select v from ctx where k = 'assoc'), 'tesoureiro', private.brt_today())$$,
  '23514', null, 'a mesma função no mesmo período não se repete');
select lives_ok($$select public.assign_org_role('00000000-0000-0000-0000-0000000000c3', (select v from ctx where k = 'assoc'), 'presidente', private.brt_today())$$,
  'atribui a presidência da Associação');
select lives_ok($$select public.assign_org_role('00000000-0000-0000-0000-0000000000c5', (select v from ctx where k = 'assoc'), 'tesoureiro', private.brt_today() + 10)$$,
  'atribui função que só começa no futuro');

-- Tesoureira: escopo da Associação
select public.t_login('00000000-0000-0000-0000-0000000000c2');
select ok((select count(*) from public.chart_of_accounts where organization_id = (select v from ctx where k = 'assoc')) > 0,
  'tesoureira lê o plano de contas da Associação');
select is((select count(*) from public.chart_of_accounts where organization_id = (select v from ctx where k = 'rep')), 0::bigint,
  'tesoureira não lê nada da República');
select throws_ok($$select * from public.fin_account_balances((select v from ctx where k = 'rep'))$$, '42501', null,
  'tesoureira não vê saldos da República');
select lives_ok($$select * from public.fin_account_balances((select v from ctx where k = 'assoc'))$$, 'tesoureira vê saldos da Associação');
select throws_ok($$select public.fin_create_transaction((select v from ctx where k = 'rep'), 'despesa', 1000, private.brt_today(), null, 'Na República')$$,
  '42501', null, 'tesoureira não lança na República');
insert into ctx select 'tx', public.fin_create_transaction((select v from ctx where k = 'assoc'), 'contribuicao', 5000, private.brt_today(), null, 'Mensalidade');
select isnt((select v from ctx where k = 'tx'), null, 'tesoureira lança na Associação');
select throws_ok($$select public.fin_confirm_transaction((select v from ctx where k = 'tx'),
    (select id from public.chart_of_accounts where code = '1.1' and organization_id = (select v from ctx where k = 'assoc')),
    (select id from public.chart_of_accounts where code = '4.1' and organization_id = (select v from ctx where k = 'assoc')))$$,
  '42501', null, 'tesoureira não confirma (a função não tem essa permissão)');
select ok(exists (select 1 from public.my_org_permissions() where permission = 'finance.ledger_create'),
  'a pessoa vê as permissões das próprias funções');

-- Presidente confirma
select public.t_login('00000000-0000-0000-0000-0000000000c3');
select lives_ok($$select public.fin_confirm_transaction((select v from ctx where k = 'tx'),
    (select id from public.chart_of_accounts where code = '1.1' and organization_id = (select v from ctx where k = 'assoc')),
    (select id from public.chart_of_accounts where code = '4.1' and organization_id = (select v from ctx where k = 'assoc')))$$,
  'presidente confirma o lançamento da tesoureira');
select throws_ok($$select public.fin_create_transaction((select v from ctx where k = 'assoc'), 'despesa', 100, private.brt_today(), null, 'Presidente lança')$$,
  '42501', null, 'presidente não lança (só confirma)');
select is((select balance_cents from public.fin_account_balances((select v from ctx where k = 'assoc')) where code = '1.1'), 5000::bigint,
  'saldo da Associação reflete a confirmação');

-- Integrante sem função e função futura
select public.t_login('00000000-0000-0000-0000-0000000000c5');
select is((select count(*) from public.financial_transactions), 0::bigint, 'função que ainda não começou não vale');
select is((select count(*) from public.user_role_assignments), 3::bigint, 'integrantes veem quem ocupa as funções');

-- Encerrar
select public.t_login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.end_org_role((select v from ctx where k = 'a_tes'), private.brt_today() - 1)$$, '23514', null, 'data final no passado é recusada');
select lives_ok($$select public.end_org_role((select v from ctx where k = 'a_tes'))$$, 'administrador encerra a função agora');
select throws_ok($$select public.end_org_role((select v from ctx where k = 'a_tes'))$$, '23514', null, 'função encerrada não se encerra de novo');
select public.t_login('00000000-0000-0000-0000-0000000000c2');
select is((select count(*) from public.financial_transactions), 0::bigint, 'função encerrada deixa de valer');

-- Mandato concede a função
select public.t_login('00000000-0000-0000-0000-0000000000c1');
insert into public.governance_bodies (organization_id, name, kind, created_by)
  values ((select v from ctx where k = 'rep'), 'Gestão da casa', 'diretoria', '00000000-0000-0000-0000-0000000000c1');
insert into public.mandates (organization_id, body_id, member_id, office, starts_on, created_by, role_key)
  select (select v from ctx where k = 'rep'), id, '00000000-0000-0000-0000-0000000000c4', 'Gestor', private.brt_today() - 5,
         '00000000-0000-0000-0000-0000000000c1', 'gestor_republica'
  from public.governance_bodies where name = 'Gestão da casa';
select is((select role_key from public.user_role_assignments where mandate_id is not null), 'gestor_republica',
  'o mandato cria a atribuição da função');
select throws_ok($$select public.end_org_role(id) from public.user_role_assignments where mandate_id is not null$$, '23514', null,
  'função de mandato se encerra pelo mandato');
select public.t_login('00000000-0000-0000-0000-0000000000c4');
select lives_ok($$insert into public.governance_bodies (organization_id, name, kind, created_by)
  values ((select v from ctx where k = 'rep'), 'Comissão da festa', 'comissao', '00000000-0000-0000-0000-0000000000c4')$$,
  'gestor da República cria órgão na República');
select throws_ok($$insert into public.governance_bodies (organization_id, name, kind, created_by)
  values ((select v from ctx where k = 'assoc'), 'Comissão alheia', 'comissao', '00000000-0000-0000-0000-0000000000c4')$$,
  '42501', null, 'mas não na Associação');
select is((select count(*) from public.chart_of_accounts where organization_id = (select v from ctx where k = 'rep')), 9::bigint,
  'gestor acompanha o razão da República');
select public.t_login('00000000-0000-0000-0000-0000000000c1');
update public.mandates set ends_on = private.brt_today() - 1 where office = 'Gestor';
select is((select ends_on from public.user_role_assignments where mandate_id is not null), private.brt_today() - 1,
  'encerrar o mandato encerra a função');
select public.t_login('00000000-0000-0000-0000-0000000000c4');
select is((select count(*) from public.chart_of_accounts), 0::bigint, 'sem mandato, sem acesso');

-- Integridade
reset role;
select throws_ok($$update public.user_role_assignments set role_key = 'presidente' where id = (select v from ctx where k = 'a_tes')$$,
  '23001', null, 'atribuição não se reescreve');
select throws_ok($$delete from public.user_role_assignments$$, '23001', null, 'atribuição não se apaga');
update public.members set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000c3';
select public.t_login('00000000-0000-0000-0000-0000000000c3');
select is((select count(*) from public.financial_transactions), 0::bigint, 'conta suspensa perde as funções');
reset role;
select is((select count(*) from public.audit_logs where entity = 'user_role_assignments'), 6::bigint,
  'atribuições e encerramentos ficam auditados');
select lives_ok($$delete from public.members where id = '00000000-0000-0000-0000-0000000000c2'$$,
  'excluir a conta (LGPD) remove as funções da pessoa');
select is((select count(*) from public.user_role_assignments where member_id = '00000000-0000-0000-0000-0000000000c2'), 0::bigint,
  'nenhuma atribuição sobra da conta excluída');

select * from finish();
rollback;
