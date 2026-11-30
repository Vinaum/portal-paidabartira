-- Grupos de integrantes: visibilidade, responsáveis, fórum e caixinha do grupo.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(51);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000aa01', 'ana@example.test'),
  ('00000000-0000-0000-0000-00000000aa02', 'beto@example.test'),
  ('00000000-0000-0000-0000-00000000aa03', 'caio@example.test'),
  ('00000000-0000-0000-0000-00000000aa04', 'admin@example.test'),
  ('00000000-0000-0000-0000-00000000aa05', 'mod@example.test'),
  ('00000000-0000-0000-0000-00000000aa06', 'susp@example.test');
select private.create_member('00000000-0000-0000-0000-00000000aa01', 'ex_morador', false, 'membro', 'Ana Um', null, null);
select private.create_member('00000000-0000-0000-0000-00000000aa02', 'ex_morador', false, 'membro', 'Beto Dois', null, null);
select private.create_member('00000000-0000-0000-0000-00000000aa03', 'atual_morador', false, 'membro', 'Caio Tres', null, null);
select private.create_member('00000000-0000-0000-0000-00000000aa04', 'ex_morador', false, 'administrador', 'Admin Quatro', null, null);
select private.create_member('00000000-0000-0000-0000-00000000aa05', 'atual_morador', false, 'moderador', 'Mod Cinco', null, null);
select private.create_member('00000000-0000-0000-0000-00000000aa06', 'agregado', false, 'membro', 'Susp Seis', null, null);
update public.members set status = 'suspended' where id = '00000000-0000-0000-0000-00000000aa06';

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

-- Criar
select public.t_login('00000000-0000-0000-0000-00000000aa01');
insert into ctx select 'g', public.create_member_group('Turma 06', 'Quem entrou em 2006');
select is((select is_manager from public.member_group_members where member_id = '00000000-0000-0000-0000-00000000aa01'), true,
  'quem cria vira responsável');
insert into ctx select 'cat', id from public.forum_categories where group_id = (select v from ctx where k = 'g');
select isnt((select v from ctx where k = 'cat'), null, 'o grupo ganha uma categoria no fórum');
select throws_ok($$select public.create_member_group('X', null)$$, '23514', null, 'nome curto é recusado');

-- Visibilidade
select public.t_login('00000000-0000-0000-0000-00000000aa02');
select is((select count(*) from public.member_groups), 0::bigint, 'quem não participa não vê o grupo');
select is((select count(*) from public.member_group_members), 0::bigint, 'nem os participantes');
select is((select count(*) from public.forum_categories where group_id is not null), 0::bigint, 'nem a categoria do fórum');
select public.t_login('00000000-0000-0000-0000-00000000aa04');
select is((select count(*) from public.member_groups), 1::bigint, 'administração vê o nome do grupo');
select is((select count(*) from public.member_group_members), 1::bigint, 'e os participantes');
select is((select count(*) from public.forum_categories where group_id is not null), 0::bigint, 'mas não o fórum do grupo');

-- Participantes
select public.t_login('00000000-0000-0000-0000-00000000aa01');
select throws_ok($$select public.group_add_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa06')$$,
  '23514', null, 'conta suspensa não entra');
select lives_ok($$select public.group_add_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa02')$$,
  'responsável adiciona Beto');
select throws_ok($$select public.group_add_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa02')$$,
  '23514', null, 'não adiciona duas vezes');
select throws_ok($$select public.group_remove_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa01')$$,
  '23514', null, 'único responsável não sai deixando o grupo sem responsável');
select public.t_login('00000000-0000-0000-0000-00000000aa02');
select is((select count(*) from public.member_groups), 1::bigint, 'Beto passa a ver o grupo');
select throws_ok($$select public.group_add_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa03')$$,
  '42501', null, 'participante comum não adiciona pessoas');
select throws_ok($$select public.group_set_manager((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa02', true)$$,
  '42501', null, 'nem se torna responsável sozinho');
update public.member_groups set name = 'Outro nome';
select is((select name from public.member_groups), 'Turma 06', 'participante comum não renomeia');

-- Fórum do grupo
insert into ctx select 'topic', topic_id from public.forum_create_topic((select v from ctx where k = 'cat'), 'Churrasco da turma', 'Quem vem?');
select isnt((select v from ctx where k = 'topic'), null, 'participante abre tópico no fórum do grupo');
select public.t_login('00000000-0000-0000-0000-00000000aa03');
select throws_ok($$select * from public.forum_create_topic((select v from ctx where k = 'cat'), 'Intruso', 'Oi')$$,
  '23514', null, 'quem não participa não escreve no fórum do grupo');
select is((select count(*) from public.forum_topics where id = (select v from ctx where k = 'topic')), 0::bigint,
  'nem lê os tópicos');
select is((select count(*) from public.forum_topic_list(null, 'churrasco')), 0::bigint, 'nem acha pela busca');
select public.t_login('00000000-0000-0000-0000-00000000aa05');
select throws_ok($$select public.forum_moderate_topic((select v from ctx where k = 'topic'), 'lock')$$,
  '42501', null, 'moderação geral não modera o fórum do grupo');
select public.t_login('00000000-0000-0000-0000-00000000aa04');
select is((select count(*) from public.forum_topics), 0::bigint, 'administração não lê o fórum do grupo');
select public.t_login('00000000-0000-0000-0000-00000000aa01');
select is(public.forum_can_moderate((select v from ctx where k = 'topic')), true, 'responsável do grupo modera o fórum do grupo');
select lives_ok($$select public.forum_moderate_topic((select v from ctx where k = 'topic'), 'lock')$$, 'responsável fecha o tópico');
select public.t_login('00000000-0000-0000-0000-00000000aa02');
select is(public.forum_can_moderate((select v from ctx where k = 'topic')), false, 'participante comum não modera');

-- Caixinha do grupo
select throws_ok($$select public.create_group_fund((select v from ctx where k = 'g'), 'Vaquinha', null)$$,
  '42501', null, 'participante comum não cria a caixinha do grupo');
select public.t_login('00000000-0000-0000-0000-00000000aa01');
insert into ctx select 'fund', public.create_group_fund((select v from ctx where k = 'g'), 'Vaquinha da turma', 'Para o churrasco');
select is((select visibility::text from public.funds where id = (select v from ctx where k = 'fund')), 'group', 'caixinha nasce fechada ao grupo');
select lives_ok($$select public.finance_add_entry((select v from ctx where k = 'fund'), 'income', 5000, private.brt_today(), null, 'Primeira cota')$$,
  'responsável do grupo lança');
select throws_ok($$update public.funds set visibility = 'members' where id = (select v from ctx where k = 'fund')$$,
  '23514', null, 'caixinha do grupo não vira caixinha de todos');
select throws_ok($$select public.finance_set_fund_manager((select v from ctx where k = 'fund'), '00000000-0000-0000-0000-00000000aa03', true)$$,
  '23514', null, 'quem não participa não vira responsável pela caixinha');
select lives_ok($$select public.finance_set_fund_manager((select v from ctx where k = 'fund'), '00000000-0000-0000-0000-00000000aa02', true)$$,
  'Beto vira responsável pela caixinha');

select public.t_login('00000000-0000-0000-0000-00000000aa02');
select is((select balance_cents from public.fund_overview() where id = (select v from ctx where k = 'fund')), 5000::bigint,
  'participante vê o saldo da caixinha do grupo');
select lives_ok($$select public.finance_add_entry((select v from ctx where k = 'fund'), 'expense', 1000, private.brt_today(), 'Contas', 'Carvão')$$,
  'responsável pela caixinha lança');
update public.funds set name = 'Renomeada' where id = (select v from ctx where k = 'fund');
select is((select name from public.fund_overview() where id = (select v from ctx where k = 'fund')), 'Vaquinha da turma',
  'mas não configura a caixinha (isso é dos responsáveis do grupo)');

select public.t_login('00000000-0000-0000-0000-00000000aa03');
select is((select count(*) from public.fund_overview() where id = (select v from ctx where k = 'fund')), 0::bigint,
  'quem não participa não vê a caixinha');
select is((select count(*) from public.fund_expenses((select v from ctx where k = 'fund'))), 0::bigint, 'nem as despesas');
select public.t_login('00000000-0000-0000-0000-00000000aa04');
select is((select count(*) from public.fund_overview() where id = (select v from ctx where k = 'fund')), 0::bigint,
  'nem o financeiro geral');
select is((select count(*) from public.ledger_entries where fund_id = (select v from ctx where k = 'fund')), 0::bigint,
  'nem os lançamentos');
select throws_ok($$select public.finance_add_entry((select v from ctx where k = 'fund'), 'income', 100, private.brt_today(), null, 'Admin')$$,
  '42501', null, 'nem lança');

-- Sair do grupo tira a responsabilidade pela caixinha
select public.t_login('00000000-0000-0000-0000-00000000aa02');
select lives_ok($$select public.group_remove_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa02')$$,
  'Beto sai do grupo');
select is((select count(*) from public.fund_overview() where id = (select v from ctx where k = 'fund')), 0::bigint,
  'e deixa de ver a caixinha');
reset role;
select is((select count(*) from public.fund_managers where fund_id = (select v from ctx where k = 'fund')), 0::bigint,
  'e deixa de ser responsável por ela');

-- Administração resolve grupo sem responsável; exclusão
select public.t_login('00000000-0000-0000-0000-00000000aa04');
select lives_ok($$select public.group_add_member((select v from ctx where k = 'g'), '00000000-0000-0000-0000-00000000aa03', true)$$,
  'administração pode pôr um responsável');
select public.t_login('00000000-0000-0000-0000-00000000aa01');
select lives_ok($$update public.member_groups set name = 'Turma 2006' where id = (select v from ctx where k = 'g')$$, 'responsável renomeia');
reset role;
select is((select name from public.forum_categories where id = (select v from ctx where k = 'cat')), 'Turma 2006', 'a categoria acompanha o nome');
select public.t_login('00000000-0000-0000-0000-00000000aa01');
select throws_ok($$select * from public.delete_member_group((select v from ctx where k = 'g'))$$, '23514', null,
  'grupo com caixinha não se exclui');
-- Grupo sem caixinha: excluir leva junto o fórum
select public.t_login('00000000-0000-0000-0000-00000000aa03');
insert into ctx select 'g2', public.create_member_group('Time de futebol', null);
insert into ctx select 'cat2', id from public.forum_categories where group_id = (select v from ctx where k = 'g2');
select * from public.forum_create_topic((select v from ctx where k = 'cat2'), 'Jogo sábado', 'Quem joga?');
select public.t_login('00000000-0000-0000-0000-00000000aa01');
select throws_ok($$select * from public.delete_member_group((select v from ctx where k = 'g2'))$$, '42501', null,
  'quem não é responsável não exclui');
select public.t_login('00000000-0000-0000-0000-00000000aa03');
select lives_ok($$select * from public.delete_member_group((select v from ctx where k = 'g2'))$$, 'responsável exclui o grupo');
reset role;
select is((select count(*) from public.forum_categories where id = (select v from ctx where k = 'cat2')), 0::bigint,
  'a categoria do fórum some junto');
select is((select count(*) from public.forum_topics where category_id = (select v from ctx where k = 'cat2')), 0::bigint,
  'e os tópicos');

select * from finish();
rollback;
