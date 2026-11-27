-- Fecha o pedido de acesso público. O portal passa a ser aberto a visitantes,
-- e quem entra como integrante chega só por convite da administração
-- (`admin_invite_member`). A função continua existindo para não quebrar o
-- histórico, mas ninguém de fora (nem logado) a chama mais. Para reabrir,
-- basta conceder de novo o EXECUTE a `anon`.
revoke execute on function public.submit_membership_request(text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
