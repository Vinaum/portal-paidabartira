"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireActiveMember, requirePermission } from "@/lib/auth/session";
import { fieldErrorsFrom, isDeleteConfirmed, type FormState } from "@/lib/form";
import { PERMISSIONS } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { ASSOCIATION_BUCKET } from "./queries";
import { fromLocalInput } from "@/features/eventos/time";

import {
  addAssociateSchema,
  boardSchema,
  checkPdf,
  decideMemberSchema,
  documentSchema,
  dueIdSchema,
  dueSchema,
  entrySchema,
  obligationIdSchema,
  obligationSchema,
  periodSchema,
  pollSchema,
  removeDocumentSchema,
  reverseSchema,
  settingsSchema,
  voteSchema,
} from "./schemas";

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "");

/** Mensagens do próprio banco (em português) passam; o resto vira texto genérico. */
function friendly(error: { code?: string; message?: string }): string {
  if (error.code === "42501" && error.message && !/permission denied|row-level/i.test(error.message)) return error.message;
  if (error.code === "42501") return "Você não tem permissão para esta ação.";
  if ((error.code === "23514" || error.code === "no_data_found" || error.code === "P0002") && error.message && !/violates|constraint/i.test(error.message)) {
    return error.message;
  }
  return "Não foi possível concluir. Confira os dados e tente de novo.";
}

function revalidateAssociation() {
  revalidatePath("/associacao", "layout");
  revalidatePath("/admin/associacao", "layout");
}

// --- Associado -----------------------------------------------------------------------------
export async function informDue(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const values = { month: text(formData, "month"), amount: text(formData, "amount") };
  const parsed = dueSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("association_inform_due", {
    p_month: parsed.data.month,
    p_amount_cents: parsed.data.amount,
  });
  if (error) return { status: "error", message: friendly(error), values };
  revalidateAssociation();
  return { status: "success", message: "Pagamento informado. A tesouraria vai conferir o PIX." };
}

// --- Gestão ---------------------------------------------------------------------------------
export async function decideMember(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = decideMemberSchema.safeParse({ memberId: text(formData, "memberId"), status: text(formData, "status") });
  if (!parsed.success) return { status: "error", message: "Pedido inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_decide", { p_member_id: parsed.data.memberId, p_status: parsed.data.status });
  if (error) return { status: "error", message: friendly(error) };
  revalidateAssociation();
  return { status: "success", message: "Situação atualizada." };
}

export async function decideDue(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = dueIdSchema.safeParse({ dueId: text(formData, "dueId"), confirm: text(formData, "confirm") });
  if (!parsed.success) return { status: "error", message: "Pedido inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_decide_due", {
    p_due_id: parsed.data.dueId,
    p_confirm: parsed.data.confirm === "yes",
  });
  if (error) return { status: "error", message: friendly(error) };
  revalidateAssociation();
  return { status: "success", message: parsed.data.confirm === "yes" ? "Mensalidade confirmada." : "Mensalidade recusada." };
}

export async function addEntry(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const values = {
    kind: text(formData, "kind"),
    amount: text(formData, "amount"),
    occurredOn: text(formData, "occurredOn"),
    category: text(formData, "category"),
    description: text(formData, "description"),
  };
  const parsed = entrySchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const input = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("association_add_entry", {
    p_kind: input.kind,
    p_amount_cents: input.amount,
    p_occurred_on: input.occurredOn,
    p_category: input.category,
    p_description: input.description,
  });
  if (error) return { status: "error", message: friendly(error), values };
  revalidateAssociation();
  return { status: "success", message: "Lançamento registrado." };
}

export async function reverseEntry(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = reverseSchema.safeParse({ entryId: text(formData, "entryId"), reason: text(formData, "reason") });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_reverse_entry", {
    p_entry_id: parsed.data.entryId,
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: friendly(error) };
  revalidateAssociation();
  return { status: "success", message: "Lançamento estornado." };
}

export async function saveSettings(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const values = {
    pixKey: text(formData, "pixKey"),
    pixHolder: text(formData, "pixHolder"),
    pixInstructions: text(formData, "pixInstructions"),
    monthly: text(formData, "monthly"),
  };
  const parsed = settingsSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const input = parsed.data;
  if (input.pixKey && !input.pixHolder) {
    return { status: "error", fieldErrors: { pixHolder: "Informe o favorecido do PIX." }, values };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("association_save_settings", {
    p_pix_key: input.pixKey,
    p_pix_holder: input.pixHolder,
    p_pix_instructions: input.pixInstructions,
    p_monthly_cents: input.monthly,
  });
  if (error) return { status: "error", message: friendly(error), values };
  revalidateAssociation();
  return { status: "success", message: "Configuração salva." };
}

export async function addDocument(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const values = {
    kind: text(formData, "kind"),
    title: text(formData, "title"),
    description: text(formData, "description"),
    docDate: text(formData, "docDate"),
  };
  const parsed = documentSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };

  const file = formData.get("file");
  if (!(file instanceof File)) return { status: "error", fieldErrors: { file: "Escolha um arquivo PDF." }, values };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = checkPdf(bytes);
  if (problem) return { status: "error", fieldErrors: { file: problem }, values };

  const path = `docs/${randomUUID()}.pdf`;
  const storage = createAdminClient().storage.from(ASSOCIATION_BUCKET);
  const upload = await storage.upload(path, bytes, { contentType: "application/pdf" });
  if (upload.error) return { status: "error", message: "Não foi possível guardar o arquivo. Tente de novo.", values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("association_add_document", {
    p_kind: parsed.data.kind,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_doc_date: parsed.data.docDate,
    p_path: path,
    p_size_bytes: bytes.byteLength,
  });
  if (error) {
    await storage.remove([path]); // não deixa arquivo órfão
    return { status: "error", message: friendly(error), values };
  }
  revalidateAssociation();
  return { status: "success", message: "Documento publicado." };
}

export async function removeDocument(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = removeDocumentSchema.safeParse({ documentId: text(formData, "documentId") });
  if (!parsed.success) return { status: "error", message: "Documento inválido." };
  const supabase = await createClient();
  const { data: path, error } = await supabase.rpc("association_remove_document", { p_id: parsed.data.documentId });
  if (error) return { status: "error", message: friendly(error) };
  if (typeof path === "string") await createAdminClient().storage.from(ASSOCIATION_BUCKET).remove([path]);
  revalidateAssociation();
  return { status: "success", message: "Documento removido." };
}

// --- Adesão por convite ---------------------------------------------------------------------
export async function addAssociate(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = addAssociateSchema.safeParse({ memberId: text(formData, "memberId") });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_add_member", { p_member_id: parsed.data.memberId });
  if (error) return { status: "error", message: friendly(error) };
  revalidateAssociation();
  return { status: "success", message: "Associado adicionado." };
}

// --- Votações -------------------------------------------------------------------------------
export async function createPoll(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const values = {
    title: text(formData, "title"),
    description: text(formData, "description"),
    opensAt: text(formData, "opensAt"),
    closesAt: text(formData, "closesAt"),
    maxChoices: text(formData, "maxChoices") || "1",
    options: text(formData, "options"),
  };
  const parsed = pollSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const opensAt = fromLocalInput(parsed.data.opensAt);
  const closesAt = fromLocalInput(parsed.data.closesAt);
  if (!opensAt || !closesAt) return { status: "error", fieldErrors: { closesAt: "Horário inválido." }, values };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("association_create_poll", {
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_opens_at: opensAt,
    p_closes_at: closesAt,
    p_options: parsed.data.options,
    p_max_choices: parsed.data.maxChoices,
  });
  if (error || typeof id !== "string") return { status: "error", message: friendly(error ?? {}), values };
  revalidateAssociation();
  redirect(`/associacao/votacoes/${id}?criada=1`);
}

export async function cancelPoll(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  if (!isDeleteConfirmed(formData)) return { status: "error", message: "Marque a confirmação para cancelar." };
  const pollId = text(formData, "pollId");
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_cancel_poll", { p_poll_id: pollId });
  if (error) return { status: "error", message: friendly(error) };
  revalidateAssociation();
  return { status: "success", message: "Votação cancelada." };
}

export async function castVote(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = voteSchema.safeParse({
    pollId: text(formData, "pollId"),
    optionIds: formData.getAll("optionId").map(String),
  });
  if (!parsed.success) return { status: "error", message: "Escolha uma opção." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_vote", { p_poll_id: parsed.data.pollId, p_option_ids: parsed.data.optionIds });
  if (error) return { status: "error", message: friendly(error) };
  revalidateAssociation();
  return { status: "success", message: "Voto registrado. Ele é secreto: fica guardado que você votou, não em quê." };
}

// --- Compliance -----------------------------------------------------------------------------
export async function approvePeriod(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const values = {
    label: text(formData, "label"),
    start: text(formData, "start"),
    end: text(formData, "end"),
    documentId: text(formData, "documentId"),
    notes: text(formData, "notes"),
  };
  const parsed = periodSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_approve_period", {
    p_label: parsed.data.label,
    p_start: parsed.data.start,
    p_end: parsed.data.end,
    p_document_id: parsed.data.documentId,
    p_notes: parsed.data.notes,
  });
  if (error) return { status: "error", message: friendly(error), values };
  revalidateAssociation();
  return { status: "success", message: "Contas do período aprovadas." };
}

export async function addObligation(_previous: FormState, formData: FormData): Promise<FormState> {
  const manager = await requirePermission(PERMISSIONS.associationManage);
  const values = { title: text(formData, "obligationTitle"), description: text(formData, "obligationDescription"), dueOn: text(formData, "dueOn") };
  const parsed = obligationSchema.safeParse(values);
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    return {
      status: "error",
      fieldErrors: { obligationTitle: errors.title ?? "", obligationDescription: errors.description ?? "", dueOn: errors.dueOn ?? "" },
      values: { obligationTitle: values.title, obligationDescription: values.description, dueOn: values.dueOn },
    };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("association_obligations").insert({
    title: parsed.data.title,
    description: parsed.data.description,
    due_on: parsed.data.dueOn,
    created_by: manager.id,
  });
  if (error) return { status: "error", message: "Não foi possível salvar a obrigação." };
  revalidateAssociation();
  return { status: "success", message: "Obrigação incluída no calendário." };
}

export async function toggleObligation(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = obligationIdSchema.safeParse({ obligationId: text(formData, "obligationId") });
  if (!parsed.success) return { status: "error", message: "Obrigação inválida." };
  const done = formData.get("done") === "1";
  const supabase = await createClient();
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const { error } = await supabase
    .from("association_obligations")
    .update({ done_on: done ? today : null })
    .eq("id", parsed.data.obligationId);
  if (error) return { status: "error", message: "Não foi possível atualizar." };
  revalidateAssociation();
  return { status: "success", message: done ? "Marcada como cumprida." : "Marcada como pendente." };
}

export async function removeObligation(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const parsed = obligationIdSchema.safeParse({ obligationId: text(formData, "obligationId") });
  if (!parsed.success) return { status: "error", message: "Obrigação inválida." };
  const supabase = await createClient();
  const { error } = await supabase.from("association_obligations").delete().eq("id", parsed.data.obligationId);
  if (error) return { status: "error", message: "Não foi possível remover." };
  revalidateAssociation();
  return { status: "success", message: "Obrigação removida." };
}

// --- Diretoria ------------------------------------------------------------------------------
export async function registerBoard(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.associationManage);
  const offices = formData.getAll("seatOffice").map(String);
  const membersIds = formData.getAll("seatMember").map(String);
  const roles = formData.getAll("seatRole").map(String);
  const seats = offices
    .map((office, index) => ({ office, memberId: membersIds[index] ?? "", roleKey: roles[index] ?? "" }))
    .filter((seat) => seat.office.trim() !== "" || seat.memberId !== "");
  const values = {
    label: text(formData, "label"),
    startsOn: text(formData, "startsOn"),
    endsOn: text(formData, "endsOn"),
    pollId: text(formData, "pollId"),
  };
  const parsed = boardSchema.safeParse({ ...values, seats });
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Confira os dados.";
    return { status: "error", message, fieldErrors: fieldErrorsFrom(parsed.error), values };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("association_register_board", {
    p_label: parsed.data.label,
    p_starts_on: parsed.data.startsOn,
    p_ends_on: parsed.data.endsOn,
    p_poll_id: parsed.data.pollId,
    p_seats: parsed.data.seats.map((seat) => ({ office: seat.office, member_id: seat.memberId, role_key: seat.roleKey || null })),
  });
  if (error) return { status: "error", message: friendly(error), values };
  revalidateAssociation();
  return { status: "success", message: "Diretoria registrada." };
}
