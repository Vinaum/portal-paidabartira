import { z } from "zod";

export const groupSchema = z.object({
  groupId: z
    .string()
    .transform((value) => (value === "" ? null : value))
    .pipe(z.uuid().nullable()),
  name: z.string().trim().min(3, "Use ao menos 3 letras.").max(60, "Use até 60 caracteres."),
  description: z
    .string()
    .trim()
    .max(300, "Use até 300 caracteres.")
    .transform((value) => (value === "" ? null : value)),
});

export const memberActionSchema = z.object({ groupId: z.uuid(), memberId: z.uuid("Escolha a pessoa.") });
export const groupIdSchema = z.object({ groupId: z.uuid() });

export const groupFundSchema = z.object({
  groupId: z.uuid(),
  name: z.string().trim().min(3, "Use ao menos 3 letras.").max(80, "Use até 80 caracteres."),
  description: z
    .string()
    .trim()
    .max(1000, "Use até 1000 caracteres.")
    .transform((value) => (value === "" ? null : value)),
});
