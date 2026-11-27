-- Exclusão definitiva de caixinhas, produtos e eventos (comunicados já podiam
-- ser apagados por quem publica).
--
-- Excluir é diferente de encerrar, esgotar ou cancelar: a linha some do banco.
-- O histórico financeiro continua protegido:
--   * caixinha com lançamentos não se exclui (o livro-caixa é imutável);
--     encerre-a em vez disso;
--   * produto com encomendas não se exclui (a encomenda aponta para ele);
--     deixe-o despublicado ou sem estoque;
--   * evento se exclui em qualquer status, junto com as confirmações de
--     presença; o servidor apaga o flyer do storage.
-- Cada exclusão fica na auditoria, só com ID e nome.

-- ---------------------------------------------------------------------------
-- Eventos: antes só rascunho; agora qualquer status, por quem gerencia eventos.
-- ---------------------------------------------------------------------------
drop policy events_delete on public.events;
create policy events_delete on public.events
  for delete to authenticated
  using ((select private.has_permission('events.manage')));

-- ---------------------------------------------------------------------------
-- Caixinhas
-- ---------------------------------------------------------------------------
create function public.delete_fund(p_fund_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_name text;
begin
  if not private.has_permission('finance.write') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select name into v_name from public.funds where id = p_fund_id for update;
  if not found then
    raise exception 'Caixinha não encontrada' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.ledger_entries where fund_id = p_fund_id) then
    raise exception 'Esta caixinha tem lançamentos e não pode ser excluída. Encerre-a para parar de receber.'
      using errcode = 'check_violation';
  end if;
  delete from public.funds where id = p_fund_id;
  perform private.log_audit('delete', 'funds', p_fund_id::text, jsonb_build_object('name', v_name));
end;
$$;

-- ---------------------------------------------------------------------------
-- Produtos: devolve o caminho da foto para o servidor apagar o arquivo.
-- ---------------------------------------------------------------------------
create function public.delete_product(p_product_id uuid) returns text
language plpgsql security definer
set search_path = ''
as $$
declare v_product public.products;
begin
  if not private.can_manage_shop() then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produto não encontrado' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.shop_order_items where product_id = p_product_id) then
    raise exception 'Este produto tem encomendas e não pode ser excluído. Despublique-o ou marque como esgotado.'
      using errcode = 'check_violation';
  end if;
  delete from public.products where id = p_product_id;
  perform private.log_audit('delete', 'products', p_product_id::text, jsonb_build_object('name', v_product.name));
  return v_product.photo_path;
end;
$$;

revoke execute on function public.delete_fund(uuid), public.delete_product(uuid) from public, anon;
grant execute on function public.delete_fund(uuid), public.delete_product(uuid) to authenticated;
