"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { fieldErrorsFrom, isDeleteConfirmed, type FormState } from "@/lib/form";
import { PERMISSIONS } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { issueInvitation } from "./invite";
import {
  POLICY_VERSION,
  cancelInvitationSchema,
  invitationSchema,
  inviteMemberSchema,
  reviewRequestSchema,
} from "./schemas";

/** Aprovar, rejeitar, pedir informações ou reabrir. A regra final é do banco. */
export async function reviewRequest(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.requestsReview);

  const parsed = reviewRequestSchema.safeParse({
    action: formData.get("action"),
    requestId: formData.get("requestId"),
    category: formData.get("category") || undefined,
    isFounder: formData.get("isFounder") === "on",
    role: formData.get("role") || "membro",
    adminNotes: formData.get("adminNotes") ?? "",
    infoRequest: formData.get("infoRequest") ?? "",
  });
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };
  }
  const input = parsed.data;

  if (input.action === "approve" && input.isFounder && input.category !== "ex_morador") {
    return {
      status: "error",
      fieldErrors: { isFounder: "O atributo fundador só vale para ex-moradores." },
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_review_request", {
    p_request_id: input.requestId,
    p_action: input.action,
    p_category: input.action === "approve" ? input.category : null,
    p_is_founder: input.action === "approve" ? input.isFounder : false,
    p_role: input.action === "approve" ? input.role : "membro",
    p_admin_notes: input.adminNotes,
    p_info_request: input.action === "request_info" ? input.infoRequest : null,
  });
  if (error) {
    return { status: "error", message: reviewErrorMessage(error.code) };
  }

  revalidatePath("/admin/solicitacoes", "layout");
  const done: Record<typeof input.action, string> = {
    approve: "Solicitação aprovada. Agora envie o convite.",
    reject: "Solicitação rejeitada.",
    request_info: "Pedido de informações registrado.",
    reopen: "Solicitação reaberta para análise.",
  };
  return { status: "success", message: done[input.action] };
}

function reviewErrorMessage(code: string | undefined): string {
  if (code === "42501") return "Você não tem permissão para esta ação ou para conceder este papel.";
  if (code === "23514") return "A solicitação não está em um estado que permita esta ação.";
  return "Não foi possível concluir. Recarregue a página e tente de novo.";
}

/** Envia (ou reenvia) o convite de uma solicitação aprovada. */
export async function createInvitation(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.requestsReview);
  const parsed = invitationSchema.safeParse({
    requestId: formData.get("requestId"),
    mode: formData.get("mode"),
  });
  if (!parsed.success) return { status: "error", message: "Pedido inválido." };
  const result = await issueInvitation(parsed.data.requestId, parsed.data.mode);
  revalidatePath("/admin/solicitacoes", "layout");
  return result;
}

/**
 * Convite direto: a administração cadastra a pessoa já aprovada (categoria e
 * papel) e envia o convite por e-mail ou gera o link para o WhatsApp.
 */
export async function inviteMember(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.requestsReview);
  const values = {
    fullName: String(formData.get("fullName") ?? ""),
    nickname: String(formData.get("nickname") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    category: String(formData.get("category") ?? ""),
    role: String(formData.get("role") ?? "membro"),
    mode: String(formData.get("mode") ?? "link"),
  };
  const parsed = inviteMemberSchema.safeParse({ ...values, isFounder: formData.get("isFounder") === "on" });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const input = parsed.data;

  const supabase = await createClient();
  const { data: requestId, error } = await supabase.rpc("admin_invite_member", {
    p_full_name: input.fullName,
    p_nickname: input.nickname,
    p_email: input.email,
    p_phone: input.phone,
    p_category: input.category,
    p_is_founder: input.isFounder,
    p_role: input.role,
    p_policy_version: POLICY_VERSION,
  });
  if (error || typeof requestId !== "string") {
    const message =
      error?.code === "42501"
        ? "Você não tem permissão para convidar com este papel."
        : error?.code === "23514" && error.message && !/violates|constraint/i.test(error.message)
          ? error.message
          : "Não foi possível criar o convite.";
    return { status: "error", message, values };
  }

  const result = await issueInvitation(requestId, input.mode);
  revalidatePath("/admin/solicitacoes", "layout");
  if (result.status === "error") {
    return {
      status: "error",
      message: `O convite foi cadastrado, mas o envio falhou: ${result.message}`,
      data: { requestId },
    };
  }
  return result;
}

/** Cancela um convite ainda não aceito e apaga o usuário pendente no Auth. */
export async function cancelInvitation(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.requestsReview);
  const parsed = cancelInvitationSchema.safeParse({ requestId: formData.get("requestId") });
  if (!parsed.success) return { status: "error", message: "Pedido inválido." };
  if (!isDeleteConfirmed(formData)) return { status: "error", message: "Marque a confirmação para cancelar." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_cancel_invitation", { p_request_id: parsed.data.requestId });
  if (error) {
    return {
      status: "error",
      message: error.code === "23514" ? "Este convite já foi aceito ou não está mais pendente." : "Não foi possível cancelar.",
    };
  }
  const admin = createAdminClient();
  for (const row of (data ?? []) as { auth_user_id: string }[]) {
    await admin.auth.admin.deleteUser(row.auth_user_id);
  }
  revalidatePath("/admin/solicitacoes", "layout");
  redirect("/admin/solicitacoes?cancelado=1");
}
