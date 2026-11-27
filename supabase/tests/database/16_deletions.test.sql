-- Exclusão definitiva: caixinha, produto, evento e comunicado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'admin@example.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'mod@example.test'),
  ('00000000-0000-0000-0000-0000000000d3', 'comum@example.test');
select private.create_member('00000000-0000-0000-0000-0000000000d1', 'ex_morador', false, 'administrador', 'Admin Um', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000d2', 'atual_morador', false, 'moderador', 'Moderador Dois', null, null);
select private.create_member('00000000-0000-0000-0000-0000000000d3', 'agregado', false, 'membro', 'Comum Tres', null, null);

create function public.t_login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
grant execute on function public.t_login(uuid) to authenticated;
grant usage on schema extensions to anon, authenticated;
grant execute on all functions in schema extensions to anon, authenticated;

insert into public.funds (id, name, visibility) values
  ('00000000-0000-0000-0000-00000000f001', 'Caixinha de teste', 'members'),
  ('00000000-0000-0000-0000-00000000f002', 'Caixinha com histórico', 'members');
insert into public.fund_managers (fund_id, member_id) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000d3');
insert into public.ledger_entries (fund_id, kind, amount_cents, occurred_on, description) values
  ('00000000-0000-0000-0000-00000000f002', 'income', 1000, '2026-11-01', 'Entrada de teste');

insert into public.products (id, name, price_cents, is_published, photo_path) values
  ('00000000-0000-0000-0000-00000000a001', 'Produto de teste', 1000, false, '00000000-0000-0000-0000-00000000a001/foto.webp'),
  ('00000000-0000-0000-0000-00000000a002', 'Produto vendido', 1000, true, null);
insert into public.shop_orders (id, member_id, status, total_cents) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000d3', 'requested', 1000);
insert into public.shop_order_items (order_id, product_id, product_name, unit_price_cents, quantity) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a002', 'Produto vendido', 1000, 1);

insert into public.events (id, title, starts_at, visibility, status) values
  ('00000000-0000-0000-0000-00000000e001', 'Evento publicado', now() + interval '5 days', 'members', 'published');
insert into public.event_rsvps (event_id, member_id, answer) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000d3', 'going');

-- Visitante e integrante comum
set local role anon;
select throws_ok($$select public.delete_fund('00000000-0000-0000-0000-00000000f001')$$, '42501', null, 'visitante não exclui caixinha');
reset role;
select public.t_login('00000000-0000-0000-0000-0000000000d3');
select throws_ok($$select public.delete_fund('00000000-0000-0000-0000-00000000f001')$$, '42501', null,
  'responsável pela caixinha não a exclui');
select throws_ok($$select public.delete_product('00000000-0000-0000-0000-00000000a001')$$, '42501', null,
  'integrante comum não exclui produto');
delete from public.events where id = '00000000-0000-0000-0000-00000000e001';
reset role;
select is((select count(*) from public.events where id = '00000000-0000-0000-0000-00000000e001'), 1::bigint,
  'integrante comum não exclui evento');

-- Caixinha
select public.t_login('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$select public.delete_fund('00000000-0000-0000-0000-00000000f002')$$, '23514', null,
  'caixinha com lançamentos não se exclui');
select lives_ok($$select public.delete_fund('00000000-0000-0000-0000-00000000f001')$$, 'administrador exclui caixinha sem lançamentos');
select throws_ok($$select public.delete_fund('00000000-0000-0000-0000-00000000f001')$$, 'P0002', null,
  'caixinha já excluída não é encontrada');
reset role;
select is((select count(*) from public.funds where id = '00000000-0000-0000-0000-00000000f001'), 0::bigint, 'a caixinha sumiu do banco');
select is((select count(*) from public.fund_managers where fund_id = '00000000-0000-0000-0000-00000000f001'), 0::bigint,
  'responsáveis saem junto');
select is((select count(*) from public.ledger_entries), 1::bigint, 'o livro-caixa da outra caixinha continua');

-- Produto
select public.t_login('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$select public.delete_product('00000000-0000-0000-0000-00000000a002')$$, '23514', null,
  'produto com encomenda não se exclui');
select is(public.delete_product('00000000-0000-0000-0000-00000000a001'), '00000000-0000-0000-0000-00000000a001/foto.webp',
  'exclui o produto e devolve a foto para apagar');
reset role;
select is((select count(*) from public.products where id = '00000000-0000-0000-0000-00000000a001'), 0::bigint, 'o produto sumiu do banco');
select is((select count(*) from public.shop_order_items), 1::bigint, 'encomendas existentes continuam');

-- Evento publicado, com presenças
select public.t_login('00000000-0000-0000-0000-0000000000d2');
delete from public.events where id = '00000000-0000-0000-0000-00000000e001';
reset role;
select is((select count(*) from public.events where id = '00000000-0000-0000-0000-00000000e001'), 0::bigint,
  'quem gerencia eventos exclui evento publicado');
select is((select count(*) from public.event_rsvps where event_id = '00000000-0000-0000-0000-00000000e001'), 0::bigint,
  'as presenças saem junto');

-- Comunicado
insert into public.announcements (id, title, body) values
  ('00000000-0000-0000-0000-00000000b001', 'Comunicado de teste', 'Texto do comunicado de teste');
select public.t_login('00000000-0000-0000-0000-0000000000d1');
delete from public.announcements where id = '00000000-0000-0000-0000-00000000b001';
reset role;
select is((select count(*) from public.announcements where id = '00000000-0000-0000-0000-00000000b001'), 0::bigint,
  'administrador exclui comunicado');

-- Auditoria
select is((select count(*) from public.audit_logs where action = 'delete' and entity = 'funds'), 1::bigint, 'exclusão de caixinha auditada');
select is((select count(*) from public.audit_logs where action = 'delete' and entity = 'products'), 1::bigint, 'exclusão de produto auditada');
select is((select count(*) from public.audit_logs where action = 'delete' and entity = 'events'), 1::bigint, 'exclusão de evento auditada');

select * from finish();
rollback;
