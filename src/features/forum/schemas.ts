import { z } from "zod";

export const MAX_PHOTOS = 4;
export const TOPIC_TITLE_MAX = 140;
export const POST_BODY_MAX = 10000;

const title = z
  .string()
  .trim()
  .min(3, "O título precisa de ao menos 3 letras.")
  .max(TOPIC_TITLE_MAX, `Use até ${TOPIC_TITLE_MAX} caracteres.`);
const body = z
  .string()
  .trim()
  .min(1, "Escreva a mensagem.")
  .max(POST_BODY_MAX, `Use até ${POST_BODY_MAX} caracteres.`);

export const topicSchema = z.object({ categoryId: z.uuid("Escolha uma categoria."), title, body });
export const replySchema = z.object({ topicId: z.uuid(), body });
export const editPostSchema = z.object({ postId: z.uuid(), body });
export const editTitleSchema = z.object({ topicId: z.uuid(), title });
export const idSchema = z.object({ id: z.uuid() });
export const photoIdSchema = z.object({ postId: z.uuid(), photoId: z.uuid() });

export const MODERATION_ACTIONS = ["pin", "unpin", "lock", "unlock", "hide", "unhide"] as const;
export const moderateSchema = z.object({
  topicId: z.uuid(),
  action: z.enum(MODERATION_ACTIONS),
  reason: z
    .string()
    .trim()
    .max(200, "Use até 200 caracteres.")
    .transform((value) => (value === "" ? null : value)),
});
export const hidePostSchema = z.object({ postId: z.uuid(), hidden: z.boolean() });

/** Nome de categoria vira endereço: minúsculas, sem acento, palavras com hífen. */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export const categorySchema = z.object({
  categoryId: z
    .string()
    .transform((value) => (value === "" ? null : value))
    .pipe(z.uuid().nullable()),
  name: z.string().trim().min(2, "Use ao menos 2 letras.").max(60, "Use até 60 caracteres."),
  description: z
    .string()
    .trim()
    .max(300, "Use até 300 caracteres.")
    .transform((value) => (value === "" ? null : value)),
  position: z.coerce.number().int("Use um número inteiro.").min(0, "Use de 0 a 999.").max(999, "Use de 0 a 999."),
  isActive: z.boolean(),
});

/** Busca: espaços nas pontas fora; vazio vira nulo; limita o tamanho. */
export function normalizeQuery(value: string | string[] | undefined): string | null {
  const text = (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  return text === "" ? null : text.slice(0, 80);
}
