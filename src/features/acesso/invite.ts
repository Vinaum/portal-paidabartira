import "server-only";

import type { FormState } from "@/lib/form";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { getAccessRequest, listInvitations } from "./queries";

/**
 * Cria o usuário convidado no Supabase Auth e registra o convite.
 *
 * Usa a chave secreta (ver lib/supabase/admin.ts): quem chama confere antes a
 * permissão do administrador, e o registro em auditoria é feito por
 * `admin_register_invitation`.
 *
 * Modos:
 *   email -> o Supabase envia o e-mail de convite (exige SMTP configurado);
 *   link  -> nenhum e-mail é enviado; o administrador recebe o link uma única
 *            vez e o repassa (WhatsApp ou outro canal de confiança).
 */
export async function issueInvitation(requestId: string, mode: "email" | "link"): Promise<FormState> {
  const request = await getAccessRequest(requestId);
  if (!request || (request.status !== "approved" && request.status !== "invited")) {
    return { status: "error", message: "A solicitação precisa estar aprovada para receber convite." };
  }

  const admin = createAdminClient();

  // Reenvio: convites ainda não aceitos são descartados junto com o usuário
  // pendente no Auth (um convite não aceito nunca tem integrante associado).
  const pending = (await listInvitations(requestId)).filter((invitation) => !invitation.accepted_at);
  for (const invitation of pending) {
    const { error } = await admin.auth.admin.deleteUser(invitation.auth_user_id);
    if (error) return { status: "error", message: "Não foi possível substituir o convite anterior." };
  }

  let userId: string;
  let invitePath: string | null = null;

  if (mode === "email") {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(request.email);
    if (error || !data.user) {
      return {
        status: "error",
        message:
          "O Supabase não enviou o e-mail. Sem SMTP próprio, ele só envia para endereços da equipe do projeto. Gere o link e envie pelo WhatsApp.",
      };
    }
    userId = data.user.id;
  } else {
    const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email: request.email });
    if (error || !data.user || !data.properties?.hashed_token) {
      return { status: "error", message: "Não foi possível gerar o link de convite." };
    }
    userId = data.user.id;
    invitePath = `/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=invite`;
  }

  const supabase = await createClient();
  const { error: registerError } = await supabase.rpc("admin_register_invitation", {
    p_request_id: requestId,
    p_auth_user_id: userId,
  });
  if (registerError) {
    // Sem registro não há convite válido: desfaz o usuário recém-criado.
    await admin.auth.admin.deleteUser(userId);
    return { status: "error", message: "Não foi possível registrar o convite. Nada foi enviado." };
  }

  return invitePath
    ? {
        status: "success",
        message: "Link gerado. Ele aparece só agora: envie pelo WhatsApp ou copie.",
        data: { invitePath, requestId, fullName: request.full_name, phone: request.phone ?? "" },
      }
    : { status: "success", message: `Convite enviado para ${request.email}.`, data: { requestId } };
}
