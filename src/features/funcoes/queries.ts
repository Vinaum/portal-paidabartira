import "server-only";

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

export type OrgRole = { key: string; label: string; description: string; permissions: string[] };
export type Assignment = {
  id: string;
  memberId: string;
  memberName: string;
  organizationId: string;
  roleKey: string;
  startsOn: string;
  endsOn: string | null;
  revokedAt: string | null;
  fromMandate: boolean;
};

export async function listOrganizations() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("organizations").select("id, name, kind").order("kind", { ascending: false });
  if (error) throw new Error(`Falha ao ler as organizações: ${error.message}`);
  return z.array(z.object({ id: z.uuid(), name: z.string(), kind: z.string() })).parse(data ?? []);
}

export async function listOrgRoles(): Promise<OrgRole[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("org_roles")
    .select("key, label, description, org_role_permissions(permission)")
    .order("position");
  if (error) throw new Error(`Falha ao ler as funções: ${error.message}`);
  return z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        description: z.string(),
        org_role_permissions: z.array(z.object({ permission: z.string() })),
      }),
    )
    .parse(data ?? [])
    .map((row) => ({
      key: row.key,
      label: row.label,
      description: row.description,
      permissions: row.org_role_permissions.map((item) => item.permission).sort(),
    }));
}

export async function listAssignments(): Promise<Assignment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_role_assignments")
    .select("id, member_id, organization_id, role_key, starts_on, ends_on, revoked_at, mandate_id")
    .order("starts_on", { ascending: false })
    .limit(500);
  if (error) throw new Error(`Falha ao ler as atribuições: ${error.message}`);
  const rows = z
    .array(
      z.object({
        id: z.uuid(),
        member_id: z.uuid(),
        organization_id: z.uuid(),
        role_key: z.string(),
        starts_on: z.string(),
        ends_on: z.string().nullable(),
        revoked_at: z.string().nullable(),
        mandate_id: z.uuid().nullable(),
      }),
    )
    .parse(data ?? []);
  const ids = [...new Set(rows.map((row) => row.member_id))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: found } = await supabase.rpc("member_names", { p_ids: ids });
    for (const row of (found ?? []) as { id: string; display_name: string }[]) names.set(row.id, row.display_name);
  }
  return rows.map((row) => ({
    id: row.id,
    memberId: row.member_id,
    memberName: names.get(row.member_id) ?? "Integrante",
    organizationId: row.organization_id,
    roleKey: row.role_key,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    revokedAt: row.revoked_at,
    fromMandate: row.mandate_id !== null,
  }));
}
