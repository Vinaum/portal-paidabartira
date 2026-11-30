import "server-only";

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

export type GroupSummary = {
  id: string;
  name: string;
  description: string | null;
  memberCount: number;
  isMember: boolean;
  isManager: boolean;
};
export type GroupParticipant = { memberId: string; name: string; isManager: boolean; addedAt: string };

const groupRow = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  member_group_members: z.array(z.object({ member_id: z.uuid(), is_manager: z.boolean(), added_at: z.string() })),
});

async function namesFor(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.rpc("member_names", { p_ids: [...new Set(ids)] });
  return new Map((data ?? []).map((row: { id: string; display_name: string }) => [row.id, row.display_name]));
}

/**
 * Grupos que a RLS libera: os da pessoa e, para a administração, todos (só nome
 * e participantes). `isMember` separa uns dos outros.
 */
export async function listGroups(memberId: string): Promise<GroupSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member_groups")
    .select("id, name, description, member_group_members(member_id, is_manager, added_at)")
    .order("name");
  if (error) throw new Error(`Falha ao ler os grupos: ${error.message}`);
  return z
    .array(groupRow)
    .parse(data ?? [])
    .map((row) => {
      const me = row.member_group_members.find((item) => item.member_id === memberId);
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        memberCount: row.member_group_members.length,
        isMember: Boolean(me),
        isManager: Boolean(me?.is_manager),
      };
    });
}

export async function getGroup(id: string, memberId: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member_groups")
    .select("id, name, description, member_group_members(member_id, is_manager, added_at)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o grupo: ${error.message}`);
  if (!data) return null;
  const row = groupRow.parse(data);
  const names = await namesFor(row.member_group_members.map((item) => item.member_id));
  const participants: GroupParticipant[] = row.member_group_members
    .map((item) => ({
      memberId: item.member_id,
      name: names.get(item.member_id) ?? "Integrante",
      isManager: item.is_manager,
      addedAt: item.added_at,
    }))
    .sort((a, b) => Number(b.isManager) - Number(a.isManager) || a.name.localeCompare(b.name, "pt-BR"));
  const me = participants.find((item) => item.memberId === memberId);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    participants,
    isMember: Boolean(me),
    isManager: Boolean(me?.isManager),
  };
}

/** Categoria do fórum do grupo (só aparece para quem participa). */
export async function getGroupForumSlug(groupId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("forum_categories").select("slug").eq("group_id", groupId).maybeSingle();
  return (data as { slug: string } | null)?.slug ?? null;
}

/** A pessoa é responsável por este grupo? (para a tela da caixinha do grupo) */
export async function isGroupManager(groupId: string, memberId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("member_group_members")
    .select("is_manager")
    .eq("group_id", groupId)
    .eq("member_id", memberId)
    .maybeSingle();
  return Boolean((data as { is_manager: boolean } | null)?.is_manager);
}
