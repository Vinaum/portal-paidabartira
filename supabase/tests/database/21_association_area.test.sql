-- Área da Associação: adesão por convite, associados, compliance, votação secreta e diretoria.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(41);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000ab01', 'gestao@example.test'),
  ('00000000-0000-0000-0000-00000000ab02', 'assoc1@example.test'),
  ('00000000-0000-0000-0000-00000000ab03', 'assoc2@example.test'),
  ('00000000-0000-0000-0000-00000000ab04', 'morador@example.test'),
  ('00000000-0000-0000-0000-00000000ab05', 'naoassoc@example.test');
select private.create_member('00000000-0000-0000-0000-00000000ab01', 'ex_morador', false, 'administrador', 'Gestao Um', null, null);
select private.create_member('00000000-0000-0000-0000-00000000ab02', 'ex_morador', false, 'membro', 'Associada Dois', null, null);
select private.create_member('00000000-0000-0000-0000-00000000ab03', 'agregado', false, 'membro', 'Associado Tres', null, null);
select private.create_member('00000000-0000-0000-0000-00000000ab04', 'atual_morador', false, 'membro', 'Morador Quatro', null, null);
select private.create_member('00000000-0000-0000-0000-00000000ab05', 'ex_morador', false, 'membro', 'Nao Associado', null, null);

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

-- Adesão por convite
select public.t_login('00000000-0000-0000-0000-00000000ab05');
select throws_ok($$select public.association_add_member('00000000-0000-0000-0000-00000000ab02')$$, '42501', null, 'quem não gere não adiciona');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
select lives_ok($$select public.association_add_member('00000000-0000-0000-0000-00000000ab02')$$, 'gestão adiciona ex-morador');
select lives_ok($$select public.association_add_member('00000000-0000-0000-0000-00000000ab03')$$, 'gestão adiciona agregado');
select throws_ok($$select public.association_add_member('00000000-0000-0000-0000-00000000ab04')$$, '23514', null, 'morador atual não entra');
select throws_ok($$select public.association_add_member('00000000-0000-0000-0000-00000000ab02')$$, '23514', null, 'não adiciona duas vezes');

-- Associados ativos
select public.t_login('00000000-0000-0000-0000-00000000ab02');
select is((select count(*) from public.association_active_members()), 2::bigint, 'associado vê a lista de associados');
select public.t_login('00000000-0000-0000-0000-00000000ab05');
select is((select count(*) from public.association_active_members()), 0::bigint, 'não associado não vê');
select is((select count(*) from public.association_polls_overview()), 0::bigint, 'nem as votações');
select is((select count(*) from public.association_board()), 0::bigint, 'nem a diretoria');

-- Votação secreta
select public.t_login('00000000-0000-0000-0000-00000000ab02');
select throws_ok($$select public.association_create_poll('Eleição', null, now(), now() + interval '1 day', array['Chapa A', 'Chapa B'])$$,
  '42501', null, 'associado não cria votação');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
select throws_ok($$select public.association_create_poll('Eleição', null, now(), now() + interval '1 day', array['Chapa A'])$$,
  '23514', null, 'precisa de ao menos duas opções');
select throws_ok($$select public.association_create_poll('Eleição', null, now(), now() + interval '1 day', array['Chapa A', 'chapa a'])$$,
  '23514', null, 'opções repetidas são recusadas');
insert into ctx select 'poll', public.association_create_poll('Eleição da diretoria 2027', 'Escolha uma chapa', now() - interval '1 minute', now() + interval '1 day', array['Chapa A', 'Chapa B']);
insert into ctx select 'optA', id from public.association_poll_options where label = 'Chapa A';
insert into ctx select 'optB', id from public.association_poll_options where label = 'Chapa B';
select throws_ok($$select public.association_vote((select v from ctx where k = 'poll'), array[(select v from ctx where k = 'optA')])$$,
  '42501', null, 'gestão que não é associada não vota');

select public.t_login('00000000-0000-0000-0000-00000000ab02');
select throws_ok($$select public.association_vote((select v from ctx where k = 'poll'), array[(select v from ctx where k = 'optA'), (select v from ctx where k = 'optB')])$$,
  '23514', null, 'não passa do número de escolhas');
select lives_ok($$select public.association_vote((select v from ctx where k = 'poll'), array[(select v from ctx where k = 'optA')])$$, 'associada vota');
select throws_ok($$select public.association_vote((select v from ctx where k = 'poll'), array[(select v from ctx where k = 'optB')])$$,
  '23514', null, 'não vota duas vezes');
select is((select i_voted from public.association_polls_overview() where id = (select v from ctx where k = 'poll')), true, 'sabe que já votou');
select throws_ok($$select * from public.association_poll_results((select v from ctx where k = 'poll'))$$, '23514', null,
  'resultado não sai antes do fim');
select throws_ok($$select * from public.association_poll_ballots$$, '42501', null, 'ninguém lê as cédulas');
select public.t_login('00000000-0000-0000-0000-00000000ab03');
select is((select count(*) from public.association_poll_voters), 0::bigint, 'quem votou não aparece para os outros');
select is((select voters from public.association_polls_overview() where id = (select v from ctx where k = 'poll')), 1::bigint,
  'mas a participação aparece');
select lives_ok($$select public.association_vote((select v from ctx where k = 'poll'), array[(select v from ctx where k = 'optA')])$$, 'outro associado vota');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
select throws_ok($$select * from public.association_poll_results((select v from ctx where k = 'poll'))$$, '23514', null,
  'nem a gestão vê antes do fim');
reset role;
select public.t_login('00000000-0000-0000-0000-00000000ab01');
select lives_ok($$select public.association_add_document('regimento', 'Regimento interno', null, '2026-01-01', 'docs/regimento.pdf', 1000)$$,
  'aceita o regimento interno como documento');
reset role;
select ok(not exists (select 1 from information_schema.columns where table_name = 'association_poll_ballots'
                       and column_name in ('member_id', 'created_at', 'voted_at')), 'cédula não tem pessoa nem hora');
update public.association_polls set opens_at = now() - interval '2 days', closes_at = now() - interval '1 second';
select public.t_login('00000000-0000-0000-0000-00000000ab02');
select results_eq($$select label, votes from public.association_poll_results((select v from ctx where k = 'poll'))$$,
  $$values ('Chapa A', 2::bigint), ('Chapa B', 0::bigint)$$, 'resultado depois do fim');
select throws_ok($$select public.association_vote((select v from ctx where k = 'poll'), array[(select v from ctx where k = 'optB')])$$,
  '23514', null, 'votação encerrada não recebe voto');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
select throws_ok($$select public.association_cancel_poll((select v from ctx where k = 'poll'))$$, '23514', null, 'encerrada não se cancela');

-- Diretoria
select lives_ok($$select public.association_register_board('Chapa A', '2027-01-01', '2028-12-31', (select v from ctx where k = 'poll'),
  jsonb_build_array(
    jsonb_build_object('office', 'Presidente', 'member_id', '00000000-0000-0000-0000-00000000ab02', 'role_key', 'presidente'),
    jsonb_build_object('office', 'Tesoureiro', 'member_id', '00000000-0000-0000-0000-00000000ab03', 'role_key', 'tesoureiro')))$$,
  'gestão registra a chapa eleita');
select is((select count(*) from public.association_board()), 2::bigint, 'a diretoria tem os dois cargos');
select is((select role_key from public.user_role_assignments where member_id = '00000000-0000-0000-0000-00000000ab02'), 'presidente',
  'o cargo concede a função na Associação');
select lives_ok($$select public.association_register_board('Chapa B', '2029-01-01', null, null,
  jsonb_build_array(jsonb_build_object('office', 'Presidente', 'member_id', '00000000-0000-0000-0000-00000000ab03')))$$,
  'registra a diretoria seguinte');
reset role;
select is((select ends_on from public.association_board_terms where label = 'Chapa A'), '2028-12-31'::date, 'mandato anterior mantém o fim previsto');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
select throws_ok($$select public.association_register_board('Chapa C', '2028-06-01', null, null,
  jsonb_build_array(jsonb_build_object('office', 'Presidente', 'member_id', '00000000-0000-0000-0000-00000000ab02')))$$,
  '23514', null, 'não registra diretoria antes de outra já registrada');

-- Compliance: contas por período
reset role;
insert into public.association_ledger (kind, amount_cents, occurred_on, description) values
  ('income', 10000, '2026-01-10', 'Mensalidades de janeiro'),
  ('expense', 3000, '2026-01-20', 'Conta de luz'),
  ('income', 5000, '2026-02-05', 'Mensalidades de fevereiro');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
insert into ctx select 'per', public.association_approve_period('Janeiro de 2026', '2026-01-01', '2026-01-31', null, 'Aprovado pelo conselho');
select results_eq($$select income_cents, expense_cents, balance_end_cents from public.association_account_periods$$,
  $$values (10000::bigint, 3000::bigint, 7000::bigint)$$, 'guarda os totais do período');
select throws_ok($$select public.association_approve_period('Sobreposto', '2026-01-15', '2026-02-15')$$, '23514', null, 'período sobreposto é recusado');
select throws_ok($$select public.association_approve_period('Futuro', '2026-01-01', private.brt_today())$$, '23514', null, 'período não encerrado é recusado');
select public.t_login('00000000-0000-0000-0000-00000000ab02');
select throws_ok($$select public.association_approve_period('Fevereiro', '2026-02-01', '2026-02-28')$$, '42501', null, 'associado não aprova contas');
select is((select count(*) from public.association_account_periods), 1::bigint, 'associado vê as contas aprovadas');

-- Compliance: obrigações
select throws_ok($$insert into public.association_obligations (title, due_on, created_by) values ('Assembleia anual', '2027-03-31', '00000000-0000-0000-0000-00000000ab02')$$,
  '42501', null, 'associado não cria obrigação');
select public.t_login('00000000-0000-0000-0000-00000000ab01');
insert into public.association_obligations (title, due_on, created_by) values ('Assembleia anual', '2027-03-31', '00000000-0000-0000-0000-00000000ab01');
select public.t_login('00000000-0000-0000-0000-00000000ab03');
select is((select count(*) from public.association_obligations), 1::bigint, 'associado vê o calendário de obrigações');

select * from finish();
rollback;
