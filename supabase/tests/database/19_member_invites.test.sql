-- Convite direto, cancelamento de convite, aceite da política e exclusão pela administração.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin@example.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'mod@example.test'),
  ('00000000-0000-0000-0000-0000000000e3', 'membro@example.test'),
  ('00000000-0000-0000-0000-0000000000e4', 'outroadmin@example.test'),
  ('00000000-0000-0000-0000-0000000000e5', 'super@example.test');
select private.create_member('00000000-0000-0000-0000-0000000000e1', 'ex_morador', false, 'administrador', 'Admin Um', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000e2', 'atual_morador', false, 'moderador', 'Mod Dois', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000e3', 'agregado', false, 'membro', 'Membro Tres', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000e4', 'ex_morador', false, 'administrador', 'Admin Quatro', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000e5', 'ex_morador', false, 'superadmin', 'Super Cinco', null, null);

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

-- Convite direto
select public.t_login('00000000-0000-0000-0000-0000000000e3');
select throws_ok($$select public.admin_invite_member('Nova Pessoa', null, 'nova@example.test', null, 'agregado', false, 'membro', '2026-11-26.2')$$,
  '42501', null, 'integrante comum não convida');
select public.t_login('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$select public.admin_invite_member('Nova Pessoa', null, 'nova@example.test', null, 'agregado', false, 'administrador', '2026-11-26.2')$$,
  '42501', null, 'administrador não convida já como administrador');
select throws_ok($$select public.admin_invite_member('Nova Pessoa', null, 'nova@example.test', null, 'agregado', true, 'membro', '2026-11-26.2')$$,
  '23514', null, 'fundador só para ex-morador');
select throws_ok($$select public.admin_invite_member('Nova Pessoa', null, 'MEMBRO@example.test', null, 'agregado', false, 'membro', '2026-11-26.2')$$,
  '23514', null, 'e-mail de integrante existente é recusado');
select throws_ok($$select public.admin_invite_member('Nova Pessoa', null, 'nova@example.test', null, 'agregado', false, 'membro', '1999-01')$$,
  '23514', null, 'versão de política inexistente é recusada');
insert into ctx select 'req', public.admin_invite_member(' Nova Pessoa ', 'Nova', 'Nova@Example.test', '19 99999-0000', 'agregado', false, 'moderador', '2026-11-26.2');
reset role;
select results_eq($$select status::text || '/' || origin || '/' || email || '/' || assigned_role::text from public.membership_requests where id = (select v from ctx where k = 'req')$$,
  array['approved/convite/nova@example.test/moderador'], 'convite nasce aprovado, com origem e papel');
select public.t_login('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$select public.admin_invite_member('Outra', null, 'nova@example.test', null, 'agregado', false, 'membro', '2026-11-26.2')$$,
  '23514', null, 'não duplica convite em andamento');

-- Ativação exige aceite da política para convite direto
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e6', 'nova@example.test');
select public.t_login('00000000-0000-0000-0000-0000000000e1');
select lives_ok($$select public.admin_register_invitation((select v from ctx where k = 'req'), '00000000-0000-0000-0000-0000000000e6')$$,
  'registra o convite');
select public.t_login('00000000-0000-0000-0000-0000000000e6');
select throws_ok('select public.activate_membership()', '23514', null, 'sem aceitar a política, convite direto não ativa');
select throws_ok($$select public.activate_membership('1999-01')$$, '23514', null, 'versão desconhecida não vale');
select lives_ok($$select public.activate_membership('2026-11-26.2')$$, 'aceitando a política, a conta é ativada');
reset role;
select is((select role::text from public.members where id = '00000000-0000-0000-0000-0000000000e6'), 'moderador', 'entra com o papel definido');
select is((select policy_version from public.consents where member_id = '00000000-0000-0000-0000-0000000000e6'), '2026-11-26.2',
  'consentimento registra a versão aceita');

-- Cancelar convite
select public.t_login('00000000-0000-0000-0000-0000000000e1');
insert into ctx select 'req2', public.admin_invite_member('Cancelada', null, 'cancelada@example.test', null, 'ex_morador', true, 'membro', '2026-11-26.2');
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e7', 'cancelada@example.test');
select public.t_login('00000000-0000-0000-0000-0000000000e1');
select public.admin_register_invitation((select v from ctx where k = 'req2'), '00000000-0000-0000-0000-0000000000e7');
select results_eq($$select auth_user_id from public.admin_cancel_invitation((select v from ctx where k = 'req2'))$$,
  array['00000000-0000-0000-0000-0000000000e7'::uuid], 'cancelar devolve o usuário pendente para apagar');
select is((select status::text from public.membership_requests where id = (select v from ctx where k = 'req2')), 'rejected', 'convite cancelado');
select throws_ok($$select * from public.admin_cancel_invitation((select v from ctx where k = 'req'))$$, '23514', null,
  'convite já aceito não se cancela');
select lives_ok($$select public.admin_invite_member('Cancelada', null, 'cancelada@example.test', null, 'ex_morador', false, 'membro', '2026-11-26.2')$$,
  'depois de cancelar, dá para convidar de novo');

-- Exclusão pela administração
select public.t_login('00000000-0000-0000-0000-0000000000e2');
select throws_ok($$select public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e3', 'Saiu da república')$$,
  '42501', null, 'moderador não exclui contas');
select public.t_login('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$select public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e3', 'x')$$, '23514', null, 'motivo é obrigatório');
select throws_ok($$select public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e1', 'Teste de exclusão')$$, '42501', null, 'ninguém exclui a si mesmo');
select throws_ok($$select public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e4', 'Teste de exclusão')$$, '42501', null, 'administrador não exclui outro administrador');
select throws_ok($$select public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e5', 'Teste de exclusão')$$, '42501', null, 'superadmin não se exclui por aqui');
insert into ctx select 'del', public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e3', 'Conta de teste');
select is(public.admin_open_account_deletion('00000000-0000-0000-0000-0000000000e3', 'De novo'), (select v from ctx where k = 'del'),
  'reaproveita o pedido de exclusão em andamento');
select is(public.admin_begin_account_deletion((select v from ctx where k = 'del')), '00000000-0000-0000-0000-0000000000e3'::uuid,
  'segue o mesmo fluxo da exclusão pedida pelo titular');

select * from finish();
rollback;
