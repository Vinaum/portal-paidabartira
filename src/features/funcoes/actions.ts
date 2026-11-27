"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth/session";
import { fieldErrorsFrom, type FormState } from "@/lib/form";
import { PERMISSIONS } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { assignSchema, endSchema } from "./schemas";

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "");

/** Mensagens do próprio banco (em português) passam; o resto vira texto genérico. */
function friendly(error: { code?: string; message?: string }): string {
  if (error.code === "42501") return "Você não tem permissão para esta ação.";
  if (error.code === "23514" && error.message && !/violates|constraint/i.test(error.message)) return error.message;
  return "Não foi possível concluir. Confira os dados e tente de novo.";
}

export async function assignRole(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.rolesAssign);
  const values = {
    organizationId: text(formData, "organizationId"),
    roleKey: text(formData, "roleKey"),
    memberId: text(formData, "memberId"),
    startsOn: text(formData, "startsOn"),
    endsOn: text(formData, "endsOn"),
  };
  const parsed = assignSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_org_role", {
    p_member_id: parsed.data.memberId,
    p_org: parsed.data.organizationId,
    p_role_key: parsed.data.roleKey,
    p_starts_on: parsed.data.startsOn,
    p_ends_on: parsed.data.endsOn,
  });
  if (error) return { status: "error", message: friendly(error), values };
  revalidatePath("/admin/funcoes");
  return { status: "success", message: "Função atribuída." };
}

export async function endRole(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.rolesAssign);
  const parsed = endSchema.safeParse({ assignmentId: text(formData, "assignmentId") });
  if (!parsed.success) return { status: "error", message: "Atribuição inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_org_role", { p_assignment_id: parsed.data.assignmentId });
  if (error) return { status: "error", message: friendly(error) };
  revalidatePath("/admin/funcoes");
  return { status: "success", message: "Função encerrada." };
}
