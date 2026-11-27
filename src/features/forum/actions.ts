"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireActiveMember, requirePermission } from "@/lib/auth/session";
import { fieldErrorsFrom, isDeleteConfirmed, type FormState } from "@/lib/form";
import { reencodeToWebp } from "@/lib/images";
import { PERMISSIONS } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { FORUM_BUCKET } from "./queries";
import {
  MAX_PHOTOS,
  categorySchema,
  editPostSchema,
  editTitleSchema,
  hidePostSchema,
  idSchema,
  moderateSchema,
  photoIdSchema,
  replySchema,
  slugify,
  topicSchema,
} from "./schemas";

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "");
type Supabase = Awaited<ReturnType<typeof createClient>>;

function revalidateForum(topicId?: string) {
  revalidatePath("/forum", "layout");
  if (topicId) revalidatePath(`/forum/t/${topicId}`);
}

/** Arquivos enviados no campo "photos" (vazios são ignorados). */
function photoFiles(formData: FormData): File[] {
  return formData.getAll("photos").filter((item): item is File => item instanceof File && item.size > 0);
}

/**
 * Regrava cada imagem em WebP e anexa à mensagem nas posições livres.
 * Devolve uma mensagem de erro se alguma não entrou (a mensagem em si já existe).
 */
async function attachPhotos(supabase: Supabase, memberId: string, postId: string, files: File[]): Promise<string | null> {
  if (files.length === 0) return null;
  const { data: existing } = await supabase.from("forum_post_photos").select("position").eq("post_id", postId);
  const used = new Set((existing ?? []).map((photo: { position: number }) => photo.position));
  const free = [0, 1, 2, 3].filter((slot) => !used.has(slot));
  if (files.length > free.length) return `Cada mensagem aceita até ${MAX_PHOTOS} fotos.`;

  const storage = createAdminClient().storage.from(FORUM_BUCKET);
  for (const [index, file] of files.entries()) {
    const image = await reencodeToWebp(file, 1600);
    if (!image.ok) return image.message;
    // Caminho começa pela pessoa: a exclusão de conta apaga a pasta inteira.
    const path = `${memberId}/${postId}/${crypto.randomUUID()}.webp`;
    const upload = await storage.upload(path, image.data, { contentType: "image/webp" });
    if (upload.error) return "Não foi possível salvar uma das fotos. Tente de novo.";
    const { error } = await supabase.from("forum_post_photos").insert({ post_id: postId, path, position: free[index] });
    if (error) {
      await storage.remove([path]);
      return "Não foi possível anexar uma das fotos. Tente de novo.";
    }
  }
  return null;
}

export async function createTopic(_previous: FormState, formData: FormData): Promise<FormState> {
  const member = await requireActiveMember();
  const values = { categoryId: text(formData, "categoryId"), title: text(formData, "title"), body: text(formData, "body") };
  const parsed = topicSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const files = photoFiles(formData);
  if (files.length > MAX_PHOTOS) return { status: "error", message: `Anexe até ${MAX_PHOTOS} fotos.`, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("forum_create_topic", {
      p_category_id: parsed.data.categoryId,
      p_title: parsed.data.title,
      p_body: parsed.data.body,
    })
    .single<{ topic_id: string; post_id: string }>();
  if (error || !data) return { status: "error", message: "Não foi possível abrir o tópico.", values };
  const photoError = await attachPhotos(supabase, member.id, data.post_id, files);
  revalidateForum();
  redirect(`/forum/t/${data.topic_id}${photoError ? "?foto=erro" : ""}`);
}

export async function replyToTopic(_previous: FormState, formData: FormData): Promise<FormState> {
  const member = await requireActiveMember();
  const values = { topicId: text(formData, "topicId"), body: text(formData, "body") };
  const parsed = replySchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const files = photoFiles(formData);
  if (files.length > MAX_PHOTOS) return { status: "error", message: `Anexe até ${MAX_PHOTOS} fotos.`, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_posts")
    .insert({ topic_id: parsed.data.topicId, author_id: member.id, body: parsed.data.body })
    .select("id")
    .single();
  if (error || !data) {
    return { status: "error", message: "Não foi possível responder. O tópico pode ter sido fechado.", values };
  }
  const photoError = await attachPhotos(supabase, member.id, data.id, files);
  await supabase.rpc("forum_mark_read", { p_topic_id: parsed.data.topicId });
  revalidateForum(parsed.data.topicId);
  if (photoError) return { status: "error", message: `Resposta publicada, mas ${photoError.charAt(0).toLowerCase()}${photoError.slice(1)}` };
  return { status: "success", message: "Resposta publicada." };
}

export async function editPost(_previous: FormState, formData: FormData): Promise<FormState> {
  const member = await requireActiveMember();
  const values = { postId: text(formData, "postId"), body: text(formData, "body") };
  const parsed = editPostSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const supabase = await createClient();
  // A RLS só deixa o autor alterar a própria mensagem.
  const { data, error } = await supabase
    .from("forum_posts")
    .update({ body: parsed.data.body })
    .eq("id", parsed.data.postId)
    .eq("author_id", member.id)
    .select("topic_id");
  if (error || !data?.length) return { status: "error", message: "Não foi possível salvar a mensagem.", values };
  revalidateForum(data[0]?.topic_id);
  return { status: "success", message: "Mensagem salva." };
}

export async function addPostPhotos(_previous: FormState, formData: FormData): Promise<FormState> {
  const member = await requireActiveMember();
  const parsed = idSchema.safeParse({ id: text(formData, "postId") });
  if (!parsed.success) return { status: "error", message: "Mensagem inválida." };
  const files = photoFiles(formData);
  if (files.length === 0) return { status: "error", message: "Escolha ao menos uma imagem." };
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("forum_posts")
    .select("id, topic_id, author_id")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!post || post.author_id !== member.id) return { status: "error", message: "Só quem escreveu pode anexar fotos." };
  const photoError = await attachPhotos(supabase, member.id, post.id, files);
  revalidateForum(post.topic_id);
  revalidatePath(`/forum/m/${post.id}/editar`);
  if (photoError) return { status: "error", message: photoError };
  return { status: "success", message: files.length > 1 ? "Fotos anexadas." : "Foto anexada." };
}

export async function removePostPhoto(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = photoIdSchema.safeParse({ postId: text(formData, "postId"), photoId: text(formData, "photoId") });
  if (!parsed.success) return { status: "error", message: "Foto inválida." };
  const supabase = await createClient();
  const { data: photo } = await supabase.from("forum_post_photos").select("path").eq("id", parsed.data.photoId).maybeSingle();
  if (!photo) return { status: "error", message: "Foto não encontrada." };
  const { data, error } = await supabase.from("forum_post_photos").delete().eq("id", parsed.data.photoId).select("id");
  if (error || !data?.length) return { status: "error", message: "Só quem escreveu pode remover fotos." };
  await createAdminClient().storage.from(FORUM_BUCKET).remove([photo.path]);
  revalidatePath(`/forum/m/${parsed.data.postId}/editar`);
  revalidateForum();
  return { status: "success", message: "Foto removida." };
}

/** Apaga uma resposta (a própria, ou qualquer uma pela moderação) e suas fotos. */
export async function deletePost(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = idSchema.safeParse({ id: text(formData, "id") });
  if (!parsed.success) return { status: "error", message: "Mensagem inválida." };
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("forum_posts")
    .select("id, topic_id, forum_post_photos(path)")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!post) return { status: "error", message: "Mensagem não encontrada." };
  const { data, error } = await supabase.from("forum_posts").delete().eq("id", parsed.data.id).select("id");
  if (error || !data?.length) return { status: "error", message: "Não foi possível apagar a mensagem." };
  const paths = (post.forum_post_photos as { path: string }[]).map((photo) => photo.path);
  if (paths.length > 0) await createAdminClient().storage.from(FORUM_BUCKET).remove(paths);
  revalidateForum(post.topic_id);
  return { status: "success", message: "Mensagem apagada." };
}

/** Apaga o tópico inteiro: autor (sem respostas de outras pessoas) ou moderação. */
export async function deleteTopic(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireActiveMember();
  const parsed = idSchema.safeParse({ id: text(formData, "topicId") });
  if (!parsed.success) return { status: "error", message: "Tópico inválido." };
  if (!isDeleteConfirmed(formData)) return { status: "error", message: "Marque a confirmação para apagar." };
  const supabase = await createClient();
  const { data: posts } = await supabase
    .from("forum_posts")
    .select("forum_post_photos(path)")
    .eq("topic_id", parsed.data.id);
  const { data, error } = await supabase.from("forum_topics").delete().eq("id", parsed.data.id).select("id");
  if (error || !data?.length) {
    return { status: "error", message: "Não foi possível apagar. Se outras pessoas já responderam, só a moderação pode." };
  }
  const paths = (posts ?? []).flatMap((post) => (post.forum_post_photos as { path: string }[]).map((photo) => photo.path));
  if (paths.length > 0) await createAdminClient().storage.from(FORUM_BUCKET).remove(paths);
  revalidateForum();
  redirect("/forum?apagado=1");
}

export async function editTopicTitle(_previous: FormState, formData: FormData): Promise<FormState> {
  const member = await requireActiveMember();
  const values = { topicId: text(formData, "topicId"), title: text(formData, "title") };
  const parsed = editTitleSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_topics")
    .update({ title: parsed.data.title })
    .eq("id", parsed.data.topicId)
    .eq("author_id", member.id)
    .select("id");
  if (error || !data?.length) return { status: "error", message: "Não foi possível salvar o título.", values };
  revalidateForum(parsed.data.topicId);
  return { status: "success", message: "Título salvo." };
}

const MODERATION_MESSAGES = {
  pin: "Tópico fixado no alto da categoria.",
  unpin: "Tópico desafixado.",
  lock: "Tópico fechado para novas respostas.",
  unlock: "Tópico reaberto.",
  hide: "Tópico ocultado.",
  unhide: "Tópico reexibido.",
} as const;

export async function moderateTopic(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.forumModerate);
  const parsed = moderateSchema.safeParse({
    topicId: text(formData, "topicId"),
    action: text(formData, "action"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("forum_moderate_topic", {
    p_topic_id: parsed.data.topicId,
    p_action: parsed.data.action,
    p_reason: parsed.data.reason ?? "",
  });
  if (error) return { status: "error", message: "Não foi possível aplicar a moderação." };
  revalidateForum(parsed.data.topicId);
  return { status: "success", message: MODERATION_MESSAGES[parsed.data.action] };
}

export async function setPostHidden(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.forumModerate);
  const parsed = hidePostSchema.safeParse({ postId: text(formData, "postId"), hidden: formData.get("hidden") === "1" });
  if (!parsed.success) return { status: "error", message: "Mensagem inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("forum_set_post_hidden", { p_post_id: parsed.data.postId, p_hidden: parsed.data.hidden });
  if (error) return { status: "error", message: "Não foi possível alterar a mensagem." };
  revalidateForum();
  return { status: "success", message: parsed.data.hidden ? "Mensagem ocultada." : "Mensagem reexibida." };
}

export async function saveCategory(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.forumManage);
  const values = {
    categoryId: text(formData, "categoryId"),
    name: text(formData, "name"),
    description: text(formData, "description"),
    position: text(formData, "position"),
  };
  const parsed = categorySchema.safeParse({ ...values, isActive: formData.get("isActive") === "on" });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  const input = parsed.data;
  const fields = { name: input.name, description: input.description, position: input.position, is_active: input.isActive };
  const supabase = await createClient();
  if (input.categoryId) {
    const { data, error } = await supabase.from("forum_categories").update(fields).eq("id", input.categoryId).select("id");
    if (error || !data?.length) {
      return { status: "error", message: error?.code === "23505" ? "Já existe uma categoria com esse nome." : "Não foi possível salvar.", values };
    }
  } else {
    const slug = slugify(input.name);
    if (slug.length < 2) return { status: "error", fieldErrors: { name: "Use letras ou números no nome." }, values };
    const { error } = await supabase.from("forum_categories").insert({ ...fields, slug });
    if (error) {
      return { status: "error", message: error.code === "23505" ? "Já existe uma categoria com esse nome." : "Não foi possível criar.", values };
    }
  }
  revalidateForum();
  revalidatePath("/admin/forum");
  return { status: "success", message: input.categoryId ? "Categoria salva." : "Categoria criada." };
}
