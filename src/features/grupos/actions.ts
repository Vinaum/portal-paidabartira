"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireActiveMember } from "@/lib/auth/session";
import { fieldErrorsFrom, isDeleteConfirmed, type FormState } from "@/lib/form";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { groupFundSchema, groupIdSchema, groupSchema, memberActionSchema } from "./schemas";

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "");

/** Mensagens do próprio banco (em português) passam; o resto vira texto genérico. */
function friendly(error: { code?: string; message?: string }): string {
  const own = error.message && !/violates|constraint|permission denied|row-level/i.test(error.message);
  if ((error.code === "42501" || error.code === "23514" || error.code === "P0002") && own) return error.message!;
  if (error.code === "42501") return "Você não tem permissão para esta ação.";
  return "Não foi possível concluir. Tente de novo.";
}

function revalidateGroups(groupId?: string) {
  revalidatePath("/grupos");
  if (groupId) revalidatePath(`/grupos/${groupId}`);
  revalidatePath("/forum", "layout");
  revalidatePath("/financeiro", "layout");
}

export async function saveGroup(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const values = { groupId: text(formData, "groupId"), name: text(formData, "name"), description: text(formData, "description") };
  const parsed = groupSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const supabase = await createClient();
  if (parsed.data.groupId) {
    const { data, error } = await supabase
      .from("member_groups")
      .update({ name: parsed.data.name, description: parsed.data.description })
      .eq("id", parsed.data.groupId)
      .select("id");
    if (error || !data?.length) return { status: "error", message: "Só os responsáveis editam o grupo.", values };
    revalidateGroups(parsed.data.groupId);
    return { status: "success", message: "Grupo salvo." };
  }
  const { data: id, error } = await supabase.rpc("create_member_group", {
    p_name: parsed.data.name,
    p_description: parsed.data.description,
  });
  if (error || typeof id !== "string") return { status: "error", message: friendly(error ?? {}), values };
  revalidateGroups();
  redirect(`/grupos/${id}?criado=1`);
}

export async function addGroupMember(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = memberActionSchema.safeParse({ groupId: text(formData, "groupId"), memberId: text(formData, "memberId") });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("group_add_member", {
    p_group_id: parsed.data.groupId,
    p_member_id: parsed.data.memberId,
    p_as_manager: formData.get("asManager") === "on",
  });
  if (error) return { status: "error", message: friendly(error) };
  revalidateGroups(parsed.data.groupId);
  return { status: "success", message: "Pessoa adicionada ao grupo." };
}

export async function removeGroupMember(_previous: FormState, formData: FormData): Promise<FormState> {
  const me = await requireActiveMember();
  const parsed = memberActionSchema.safeParse({ groupId: text(formData, "groupId"), memberId: text(formData, "memberId") });
  if (!parsed.success) return { status: "error", message: "Pedido inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("group_remove_member", {
    p_group_id: parsed.data.groupId,
    p_member_id: parsed.data.memberId,
  });
  if (error) return { status: "error", message: friendly(error) };
  revalidateGroups(parsed.data.groupId);
  if (parsed.data.memberId === me.id) redirect("/grupos?saiu=1");
  return { status: "success", message: "Pessoa removida do grupo." };
}

export async function setGroupManager(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = memberActionSchema.safeParse({ groupId: text(formData, "groupId"), memberId: text(formData, "memberId") });
  if (!parsed.success) return { status: "error", message: "Pedido inválido." };
  const makeManager = formData.get("manager") === "1";
  const supabase = await createClient();
  const { error } = await supabase.rpc("group_set_manager", {
    p_group_id: parsed.data.groupId,
    p_member_id: parsed.data.memberId,
    p_is_manager: makeManager,
  });
  if (error) return { status: "error", message: friendly(error) };
  revalidateGroups(parsed.data.groupId);
  return { status: "success", message: makeManager ? "Agora é responsável." : "Deixou de ser responsável." };
}

/** Exclui o grupo e o fórum dele (as fotos do fórum saem do storage). */
export async function deleteGroup(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = groupIdSchema.safeParse({ groupId: text(formData, "groupId") });
  if (!parsed.success) return { status: "error", message: "Grupo inválido." };
  if (!isDeleteConfirmed(formData)) return { status: "error", message: "Marque a confirmação para excluir." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_member_group", { p_group_id: parsed.data.groupId });
  if (error) return { status: "error", message: friendly(error) };
  const paths = ((data ?? []) as unknown[]).filter((item): item is string => typeof item === "string");
  if (paths.length > 0) await createAdminClient().storage.from("forum-media").remove(paths);
  revalidateGroups();
  redirect("/grupos?excluido=1");
}

export async function createGroupFund(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const values = { groupId: text(formData, "groupId"), fundName: text(formData, "fundName"), fundDescription: text(formData, "fundDescription") };
  const parsed = groupFundSchema.safeParse({ groupId: values.groupId, name: values.fundName, description: values.fundDescription });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_group_fund", {
    p_group_id: parsed.data.groupId,
    p_name: parsed.data.name,
    p_description: parsed.data.description,
  });
  if (error || typeof id !== "string") return { status: "error", message: friendly(error ?? {}), values };
  revalidateGroups(parsed.data.groupId);
  redirect(`/financeiro/${id}/gerenciar?criada=1`);
}
