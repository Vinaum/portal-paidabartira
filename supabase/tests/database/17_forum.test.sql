-- Fórum: quem lê, quem escreve, moderação, novidades e busca.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(44);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'beto@example.test'),
  ('00000000-0000-0000-0000-0000000000f3', 'mod@example.test'),
  ('00000000-0000-0000-0000-0000000000f4', 'admin@example.test'),
  ('00000000-0000-0000-0000-0000000000f5', 'suspenso@example.test');
select private.create_member('00000000-0000-0000-0000-0000000000f1', 'ex_morador', false, 'membro', 'Ana Um', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000f2', 'atual_morador', false, 'membro', 'Beto Dois', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000f3', 'atual_morador', false, 'moderador', 'Mod Tres', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000f4', 'ex_morador', false, 'administrador', 'Admin Quatro', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000f5', 'agregado', false, 'membro', 'Suspenso Cinco', null, null);
update public.members set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000f5';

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
insert into ctx select 'geral', id from public.forum_categories where slug = 'geral';

-- Visitante e suspenso
set local role anon;
select throws_ok($$select * from public.forum_topics$$, '42501', null, 'visitante não lê o fórum');
select throws_ok($$select * from public.forum_categories$$, '42501', null, 'visitante não lê categorias');
reset role;
select public.t_login('00000000-0000-0000-0000-0000000000f5');
select throws_ok($$select * from public.forum_create_topic((select v from ctx where k = 'geral'), 'Tópico suspenso', 'Texto')$$,
  '42501', null, 'suspenso não abre tópico');
select is((select count(*) from public.forum_categories), 0::bigint, 'suspenso não vê categorias');

-- Abrir tópico
select public.t_login('00000000-0000-0000-0000-0000000000f1');
select is((select count(*) from public.forum_categories), 3::bigint, 'integrante vê as categorias iniciais');
insert into ctx select 'topic', topic_id from public.forum_create_topic((select v from ctx where k = 'geral'), 'Churrasco de reencontro', 'Quem topa em março? Pensei na república mesmo.');
select is((select post_count from public.forum_topics where id = (select v from ctx where k = 'topic')), 1, 'tópico nasce com a mensagem de abertura');
select is((select is_unread from public.forum_topic_list() where id = (select v from ctx where k = 'topic')), false,
  'quem abriu já leu');
select throws_ok($$select * from public.forum_create_topic(gen_random_uuid(), 'Sem categoria', 'Texto')$$, '23514', null, 'categoria inexistente é recusada');
select throws_ok($$insert into public.forum_topics (category_id, author_id, title) values ((select v from ctx where k = 'geral'), '00000000-0000-0000-0000-0000000000f1', 'Direto')$$,
  '42501', null, 'tópico só se abre pela função');
select throws_ok($$insert into public.forum_posts (topic_id, author_id, body) select v, '00000000-0000-0000-0000-0000000000f2', 'Em nome de outro' from ctx where k = 'topic'$$,
  '42501', null, 'ninguém responde em nome de outra pessoa');

-- Responder e novidades
reset role;
-- tudo roda numa transação (now() fixo): a leitura da autora fica no passado
update public.forum_reads set last_read_at = now() - interval '1 minute';
select public.t_login('00000000-0000-0000-0000-0000000000f2');
select is((select is_unread from public.forum_topic_list() where id = (select v from ctx where k = 'topic')), true,
  'tópico novo aparece como novidade');
select lives_ok($$insert into public.forum_posts (topic_id, author_id, body) select v, '00000000-0000-0000-0000-0000000000f2', 'Eu topo!' from ctx where k = 'topic'$$,
  'outro integrante responde');
insert into ctx select 'reply', id from public.forum_posts where author_id = '00000000-0000-0000-0000-0000000000f2';
select lives_ok($$select public.forum_mark_read(v) from ctx where k = 'topic'$$, 'marca como lido');
select is((select is_unread from public.forum_topic_list() where id = (select v from ctx where k = 'topic')), false, 'depois de ler, não é mais novidade');
select public.t_login('00000000-0000-0000-0000-0000000000f1');
select is((select is_unread from public.forum_topic_list() where id = (select v from ctx where k = 'topic')), true,
  'a resposta vira novidade para a autora');
select is((select post_count from public.forum_topics where id = (select v from ctx where k = 'topic')), 2, 'contagem de mensagens atualiza');

-- Busca sem acento
select is((select count(*) from public.forum_topic_list(null, 'REPUBLICA')), 1::bigint, 'busca acha no texto, sem acento e sem maiúsculas');
select is((select count(*) from public.forum_topic_list(null, 'churras')), 1::bigint, 'busca acha parte do título');
select is((select count(*) from public.forum_topic_list(null, 'inexistente')), 0::bigint, 'busca sem resultado');
select is((select count(*) from public.forum_topic_list(null, '%')), 0::bigint, 'curinga é tratado como texto');

-- Edição e exclusão pelo autor
select lives_ok($$update public.forum_posts set body = 'Quem topa em abril?' where is_opening and author_id = '00000000-0000-0000-0000-0000000000f1'$$, 'autora edita a mensagem');
select isnt((select edited_at from public.forum_posts where is_opening and author_id = '00000000-0000-0000-0000-0000000000f1'), null, 'edição fica marcada');
update public.forum_posts set body = 'Editado por outra pessoa' where id = (select v from ctx where k = 'reply');
select is((select body from public.forum_posts where id = (select v from ctx where k = 'reply')), 'Eu topo!', 'ninguém edita mensagem alheia');
delete from public.forum_topics where id = (select v from ctx where k = 'topic');
select is((select count(*) from public.forum_topics where id = (select v from ctx where k = 'topic')), 1::bigint,
  'autora não apaga tópico que já tem resposta de outra pessoa');
delete from public.forum_posts where is_opening;
select is((select count(*) from public.forum_posts where is_opening), 1::bigint, 'mensagem de abertura não se apaga sozinha');
select throws_ok($$update public.forum_topics set is_pinned = true$$, '42501', null, 'autora não fixa o próprio tópico');

-- Moderação
select throws_ok($$select public.forum_moderate_topic(v, 'lock') from ctx where k = 'topic'$$, '42501', null, 'integrante não modera');
select public.t_login('00000000-0000-0000-0000-0000000000f3');
select lives_ok($$select public.forum_moderate_topic(v, 'pin') from ctx where k = 'topic'$$, 'moderador fixa');
select lives_ok($$select public.forum_moderate_topic(v, 'lock') from ctx where k = 'topic'$$, 'moderador fecha');
select public.t_login('00000000-0000-0000-0000-0000000000f2');
select throws_ok($$insert into public.forum_posts (topic_id, author_id, body) select v, '00000000-0000-0000-0000-0000000000f2', 'Mais uma' from ctx where k = 'topic'$$,
  '42501', null, 'tópico fechado não aceita respostas');
select public.t_login('00000000-0000-0000-0000-0000000000f3');
select lives_ok($$select public.forum_set_post_hidden(v, true) from ctx where k = 'reply'$$, 'moderador oculta uma resposta');
select throws_ok($$select public.forum_set_post_hidden(id, true) from public.forum_posts where is_opening$$, 'P0002', null,
  'abertura não se oculta sozinha');
select public.t_login('00000000-0000-0000-0000-0000000000f1');
select is((select count(*) from public.forum_posts where topic_id = (select v from ctx where k = 'topic')), 1::bigint, 'resposta oculta some para os outros');
select public.t_login('00000000-0000-0000-0000-0000000000f2');
select is((select count(*) from public.forum_posts where topic_id = (select v from ctx where k = 'topic')), 2::bigint, 'autor da resposta oculta ainda a vê');
select public.t_login('00000000-0000-0000-0000-0000000000f3');
select lives_ok($$select public.forum_moderate_topic(v, 'hide', 'Fora do tema') from ctx where k = 'topic'$$, 'moderador oculta o tópico');
select public.t_login('00000000-0000-0000-0000-0000000000f2');
select is((select count(*) from public.forum_topics where id = (select v from ctx where k = 'topic')), 0::bigint, 'tópico oculto some para os outros');
select is((select count(*) from public.forum_posts where topic_id = (select v from ctx where k = 'topic')), 0::bigint, 'e as respostas também');
select public.t_login('00000000-0000-0000-0000-0000000000f1');
select is((select hidden_reason from public.forum_topics where id = (select v from ctx where k = 'topic')), 'Fora do tema', 'autora vê o tópico oculto e o motivo');

-- Categorias
select throws_ok($$insert into public.forum_categories (slug, name) values ('teste', 'Teste')$$, '42501', null, 'integrante não cria categoria');
select public.t_login('00000000-0000-0000-0000-0000000000f3');
select throws_ok($$insert into public.forum_categories (slug, name) values ('teste', 'Teste')$$, '42501', null, 'moderador não cria categoria');
select public.t_login('00000000-0000-0000-0000-0000000000f4');
select lives_ok($$insert into public.forum_categories (slug, name) values ('teste', 'Teste')$$, 'administrador cria categoria');

-- Exclusão de conta: as mensagens da pessoa somem, o tópico fica
reset role;
select lives_ok($$delete from public.members where id = '00000000-0000-0000-0000-0000000000f1'$$, 'excluir a conta não é barrado pelo fórum');
select is((select author_id from public.forum_topics where id = (select v from ctx where k = 'topic')), null, 'tópico fica sem autoria');
select is((select count(*) from public.forum_posts where topic_id = (select v from ctx where k = 'topic')), 1::bigint,
  'a resposta de outra pessoa continua');

select * from finish();
rollback;
