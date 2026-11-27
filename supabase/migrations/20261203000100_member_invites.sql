-- Convite direto, cancelamento de convite e exclusão de conta pela administração.
--
-- Convite direto: a administração cadastra nome, e-mail e (opcional) WhatsApp de
-- quem quer convidar, já com categoria e papel, sem esperar um pedido de acesso.
-- Vira uma solicitação `approved` com origem `convite`; o envio (e-mail ou link
-- para WhatsApp) segue o fluxo de convite que já existe.
--
-- Como essa pessoa não aceitou a política ao pedir acesso, ela aceita ao
-- ativar a conta (`activate_membership(p_policy_version)`), e o consentimento
-- registrado é dessa versão.
--
-- Exclusão pela administração: abre um pedido de exclusão em nome da conta
-- (registrado, com motivo) e segue os mesmos passos da exclusão pedida pelo
-- titular. Mesmas proteções: ninguém exclui a si mesmo, superadmin não se
-- exclui por aqui, administrador só pelo superadmin.

alter table public.membership_requests
  add column origin text not null default 'solicitacao' check (origin in ('solicitacao', 'convite')),
  add column invited_by uuid references public.members (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Convite direto
-- ---------------------------------------------------------------------------
create function public.admin_invite_member(
  p_full_name text,
  p_nickname text,
  p_email text,
  p_phone text,
  p_category public.member_category,
  p_is_founder boolean,
  p_role public.member_role,
  p_policy_version text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if not private.has_permission('requests.review') then
    raise exception 'Sem permissão para convidar' using errcode = 'insufficient_privilege';
  end if;
  if not private.can_assign_role(p_role) then
    raise exception 'Sem permissão para conceder este papel' using errcode = 'insufficient_privilege';
  end if;
  if p_is_founder and p_category <> 'ex_morador' then
    raise exception 'O atributo fundador só vale para ex-moradores' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.privacy_policy_versions where version = p_policy_version) then
    raise exception 'Versão da política desconhecida' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.members m join auth.users u on u.id = m.id where lower(u.email) = v_email
  ) then
    raise exception 'Já existe um integrante com este e-mail' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.membership_requests
    where lower(email) = v_email and status in ('pending', 'needs_info', 'approved', 'invited')
  ) then
    raise exception 'Já existe uma solicitação ou convite em andamento para este e-mail; abra-o em Solicitações'
      using errcode = 'check_violation';
  end if;

  insert into public.membership_requests (
    full_name, nickname, email, phone, relationship, justification, policy_version,
    status, assigned_category, assigned_is_founder, assigned_role,
    reviewed_by, reviewed_at, origin, invited_by
  ) values (
    btrim(p_full_name), nullif(btrim(coalesce(p_nickname, '')), ''), v_email, nullif(btrim(coalesce(p_phone, '')), ''),
    'Convite da administração', 'Convidado diretamente pela administração do portal.', p_policy_version,
    'approved', p_category, coalesce(p_is_founder, false), p_role,
    (select auth.uid()), now(), 'convite', (select auth.uid())
  ) returning id into v_id;

  perform private.log_audit('request.invite_direct', 'membership_requests', v_id::text,
    jsonb_build_object('category', p_category, 'is_founder', p_is_founder, 'role', p_role));
  return v_id;
end;
$$;

-- Cancela um convite ainda não aceito. Devolve os usuários pendentes do Auth
-- para o servidor apagar (um convite não aceito nunca tem integrante).
create function public.admin_cancel_invitation(p_request_id uuid)
returns table (auth_user_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare v_request public.membership_requests;
begin
  if not private.has_permission('requests.review') then
    raise exception 'Sem permissão' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.membership_requests where id = p_request_id for update;
  if not found then
    raise exception 'Solicitação não encontrada' using errcode = 'no_data_found';
  end if;
  if v_request.status not in ('approved', 'invited') then
    raise exception 'Só convite aprovado ou enviado, e ainda não aceito, pode ser cancelado'
      using errcode = 'check_violation';
  end if;
  update public.membership_requests
     set status = 'rejected',
         admin_notes = left(concat_ws(E'\n', admin_notes, 'Convite cancelado pela administração.'), 4000)
   where id = p_request_id;
  perform private.log_audit('request.invite_cancel', 'membership_requests', p_request_id::text, '{}'::jsonb);
  return query
    select i.auth_user_id from public.invitations i
    where i.request_id = p_request_id and i.accepted_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Exclusão de conta pela administração
-- ---------------------------------------------------------------------------
create function public.admin_open_account_deletion(p_member_id uuid, p_reason text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_target public.members;
  v_id uuid;
begin
  if not (private.has_permission('privacy.handle') and private.has_permission('members.manage')) then
    raise exception 'Sem permissão para excluir contas' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Informe o motivo da exclusão' using errcode = 'check_violation';
  end if;
  select * into v_target from public.members where id = p_member_id;
  if not found then
    raise exception 'Integrante não encontrado' using errcode = 'no_data_found';
  end if;
  if v_target.id = (select auth.uid()) then
    raise exception 'Você não exclui a própria conta por aqui' using errcode = 'insufficient_privilege';
  end if;
  if v_target.role = 'superadmin' then
    raise exception 'A conta de superadmin não é excluída por aqui' using errcode = 'insufficient_privilege';
  end if;
  if v_target.role = 'administrador' and not private.is_superadmin() then
    raise exception 'Somente o superadmin exclui um administrador' using errcode = 'insufficient_privilege';
  end if;

  select id into v_id from public.data_requests
   where member_id = p_member_id and kind = 'deletion' and status in ('open', 'in_progress')
   order by created_at limit 1;
  if v_id is null then
    insert into public.data_requests (member_id, kind, details)
    values (p_member_id, 'deletion', left('Exclusão pela administração: ' || btrim(p_reason), 2000))
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ativação com aceite da política
-- ---------------------------------------------------------------------------
drop function public.activate_membership();

-- Chamada pelo próprio convidado depois de definir a senha. Categoria,
-- fundador e papel vêm da solicitação aprovada. Quem foi convidado diretamente
-- precisa informar a versão da política que aceitou.
create function public.activate_membership(p_policy_version text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invitation public.invitations;
  v_request public.membership_requests;
  v_version text;
begin
  if v_uid is null then
    raise exception 'Sessão obrigatória' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.members where id = v_uid) then
    return;
  end if;

  select i.* into v_invitation
  from public.invitations i
  where i.auth_user_id = v_uid and i.accepted_at is null
  order by i.sent_at desc
  limit 1
  for update;
  if not found then
    raise exception 'Nenhum convite pendente para esta conta' using errcode = 'insufficient_privilege';
  end if;

  select * into v_request from public.membership_requests where id = v_invitation.request_id for update;
  if v_request.status <> 'invited' or v_request.assigned_category is null then
    raise exception 'A solicitação não está em estado de convite' using errcode = 'check_violation';
  end if;

  if p_policy_version is not null then
    if not exists (select 1 from public.privacy_policy_versions where version = p_policy_version) then
      raise exception 'Versão da política desconhecida' using errcode = 'check_violation';
    end if;
    v_version := p_policy_version;
  elsif v_request.origin = 'convite' then
    raise exception 'É preciso aceitar a política de privacidade' using errcode = 'check_violation';
  else
    v_version := v_request.policy_version;
  end if;

  perform private.create_member(
    v_uid, v_request.assigned_category, v_request.assigned_is_founder, v_request.assigned_role,
    v_request.full_name, v_request.nickname, v_request.id);

  insert into public.consents (member_id, policy_version, context)
  values (v_uid, v_version, 'activation');

  update public.invitations set accepted_at = now() where id = v_invitation.id;
  update public.membership_requests set status = 'activated' where id = v_request.id;

  perform private.log_audit('member.activate', 'members', v_uid::text,
    jsonb_build_object('request_id', v_request.id, 'category', v_request.assigned_category,
      'is_founder', v_request.assigned_is_founder, 'role', v_request.assigned_role,
      'origin', v_request.origin));
end;
$$;

revoke execute on function
  public.admin_invite_member(text, text, text, text, public.member_category, boolean, public.member_role, text),
  public.admin_cancel_invitation(uuid),
  public.admin_open_account_deletion(uuid, text),
  public.activate_membership(text)
  from public, anon;
grant execute on function
  public.admin_invite_member(text, text, text, text, public.member_category, boolean, public.member_role, text),
  public.admin_cancel_invitation(uuid),
  public.admin_open_account_deletion(uuid, text),
  public.activate_membership(text)
  to authenticated;
