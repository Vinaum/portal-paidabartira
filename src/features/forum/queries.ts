import "server-only";

import { z } from "zod";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const FORUM_BUCKET = "forum-media";

const categoryRow = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  position: z.number(),
  is_active: z.boolean(),
  group_id: z.uuid().nullable(),
});
export type ForumCategory = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  position: number;
  isActive: boolean;
  /** Categoria fechada de um grupo (só o grupo vê). */
  groupId: string | null;
};

const topicRow = z.object({
  id: z.uuid(),
  category_id: z.uuid(),
  author_id: z.uuid().nullable(),
  title: z.string(),
  is_pinned: z.boolean(),
  is_locked: z.boolean(),
  is_hidden: z.boolean(),
  post_count: z.number(),
  last_post_at: z.string(),
  created_at: z.string(),
  is_unread: z.boolean(),
});
export type ForumTopicSummary = {
  id: string;
  categoryId: string;
  authorId: string | null;
  authorName: string;
  title: string;
  isPinned: boolean;
  isLocked: boolean;
  isHidden: boolean;
  postCount: number;
  lastPostAt: string;
  isUnread: boolean;
};

export type ForumTopic = ForumTopicSummary & { hiddenReason: string | null; createdAt: string };

export type ForumPost = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  isOpening: boolean;
  isHidden: boolean;
  createdAt: string;
  editedAt: string | null;
  photos: { id: string; url: string | null }[];
};

const NO_AUTHOR = "Ex-integrante";

async function namesFor(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.rpc("member_names", { p_ids: unique });
  return new Map((data ?? []).map((row: { id: string; display_name: string }) => [row.id, row.display_name]));
}

function toCategory(row: z.infer<typeof categoryRow>): ForumCategory {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    position: row.position,
    isActive: row.is_active,
    groupId: row.group_id,
  };
}

/** Categorias que a RLS libera (inativas só para quem gerencia). */
export async function listCategories(): Promise<ForumCategory[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_categories")
    .select("id, slug, name, description, position, is_active, group_id")
    .order("position")
    .order("name");
  if (error) throw new Error(`Falha ao ler as categorias: ${error.message}`);
  return z.array(categoryRow).parse(data ?? []).map(toCategory);
}

export async function getCategoryBySlug(slug: string): Promise<ForumCategory | null> {
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_categories")
    .select("id, slug, name, description, position, is_active, group_id")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler a categoria: ${error.message}`);
  return data ? toCategory(categoryRow.parse(data)) : null;
}

/** Tópicos com aviso de novidade; filtro por categoria e busca no banco. */
export async function listTopics(options: { categoryId?: string; query?: string | null; limit?: number } = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("forum_topic_list", {
    p_category_id: options.categoryId ?? null,
    p_query: options.query ?? null,
    p_limit: options.limit ?? 100,
  });
  if (error) throw new Error(`Falha ao ler os tópicos: ${error.message}`);
  const rows = z.array(topicRow).parse(data ?? []);
  const names = await namesFor(rows.map((row) => row.author_id));
  return rows.map(
    (row): ForumTopicSummary => ({
      id: row.id,
      categoryId: row.category_id,
      authorId: row.author_id,
      authorName: row.author_id ? (names.get(row.author_id) ?? "Integrante") : NO_AUTHOR,
      title: row.title,
      isPinned: row.is_pinned,
      isLocked: row.is_locked,
      isHidden: row.is_hidden,
      postCount: row.post_count,
      lastPostAt: row.last_post_at,
      isUnread: row.is_unread,
    }),
  );
}

export async function getTopic(id: string): Promise<(ForumTopic & { category: ForumCategory | null }) | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_topics")
    .select(
      "id, category_id, author_id, title, is_pinned, is_locked, is_hidden, hidden_reason, post_count, last_post_at, created_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o tópico: ${error.message}`);
  if (!data) return null;
  const row = topicRow.omit({ is_unread: true }).extend({ hidden_reason: z.string().nullable() }).parse(data);
  const [names, categoryResult] = await Promise.all([
    namesFor([row.author_id]),
    supabase
      .from("forum_categories")
      .select("id, slug, name, description, position, is_active, group_id")
      .eq("id", row.category_id)
      .maybeSingle(),
  ]);
  return {
    id: row.id,
    categoryId: row.category_id,
    authorId: row.author_id,
    authorName: row.author_id ? (names.get(row.author_id) ?? "Integrante") : NO_AUTHOR,
    title: row.title,
    isPinned: row.is_pinned,
    isLocked: row.is_locked,
    isHidden: row.is_hidden,
    hiddenReason: row.hidden_reason,
    postCount: row.post_count,
    lastPostAt: row.last_post_at,
    createdAt: row.created_at,
    isUnread: false,
    category: categoryResult.data ? toCategory(categoryRow.parse(categoryResult.data)) : null,
  };
}

const postRow = z.object({
  id: z.uuid(),
  topic_id: z.uuid(),
  author_id: z.uuid(),
  body: z.string(),
  is_opening: z.boolean(),
  is_hidden: z.boolean(),
  created_at: z.string(),
  edited_at: z.string().nullable(),
  forum_post_photos: z.array(z.object({ id: z.uuid(), path: z.string(), position: z.number() })),
});
const POST_COLUMNS = "id, topic_id, author_id, body, is_opening, is_hidden, created_at, edited_at, forum_post_photos(id, path, position)";

async function buildPosts(rows: z.infer<typeof postRow>[]): Promise<ForumPost[]> {
  const paths = rows.flatMap((row) => row.forum_post_photos.map((photo) => photo.path));
  const urls = new Map<string, string>();
  if (paths.length > 0) {
    // A RLS já decidiu quem vê a mensagem; o link assinado vale por uma hora.
    const { data } = await createAdminClient().storage.from(FORUM_BUCKET).createSignedUrls(paths, 3600);
    for (const item of data ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  const names = await namesFor(rows.map((row) => row.author_id));
  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    authorName: names.get(row.author_id) ?? "Integrante",
    body: row.body,
    isOpening: row.is_opening,
    isHidden: row.is_hidden,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    photos: [...row.forum_post_photos]
      .sort((a, b) => a.position - b.position)
      .map((photo) => ({ id: photo.id, url: urls.get(photo.path) ?? null })),
  }));
}

export async function listPosts(topicId: string): Promise<ForumPost[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_posts")
    .select(POST_COLUMNS)
    .eq("topic_id", topicId)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(`Falha ao ler as mensagens: ${error.message}`);
  return buildPosts(z.array(postRow).parse(data ?? []));
}

export async function getPost(id: string): Promise<(ForumPost & { topicId: string }) | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("forum_posts").select(POST_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Falha ao ler a mensagem: ${error.message}`);
  if (!data) return null;
  const row = postRow.parse(data);
  const [post] = await buildPosts([row]);
  return post ? { ...post, topicId: row.topic_id } : null;
}

/** Registra que a pessoa leu o tópico até agora (aviso de novidades). */
export async function markTopicRead(topicId: string): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("forum_mark_read", { p_topic_id: topicId });
}

/** Quem está logado modera este tópico? (moderação geral ou responsável do grupo) */
export async function canModerateTopic(topicId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("forum_can_moderate", { p_topic_id: topicId });
  return data === true;
}
