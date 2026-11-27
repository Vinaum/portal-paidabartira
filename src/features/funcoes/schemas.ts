import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");

export const assignSchema = z
  .object({
    organizationId: z.uuid("Escolha a organização."),
    roleKey: z.string().regex(/^[a-z_]{3,40}$/, "Escolha a função."),
    memberId: z.uuid("Escolha a pessoa."),
    startsOn: isoDate,
    endsOn: z
      .string()
      .transform((value) => (value === "" ? null : value))
      .pipe(isoDate.nullable()),
  })
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, {
    path: ["endsOn"],
    message: "O fim não pode ser antes do início.",
  });

export const endSchema = z.object({ assignmentId: z.uuid() });

export type AssignmentStatus = "ativa" | "futura" | "encerrada";

/** Situação de uma atribuição num dia (datas "AAAA-MM-DD", fim incluído). */
export function assignmentStatus(
  row: { startsOn: string; endsOn: string | null; revokedAt: string | null },
  today: string,
): AssignmentStatus {
  if (row.revokedAt || (row.endsOn !== null && row.endsOn < today)) return "encerrada";
  if (row.startsOn > today) return "futura";
  return "ativa";
}
