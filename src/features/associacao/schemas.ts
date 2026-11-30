import { z } from "zod";

import { parseBRL } from "@/features/caixinha/money";
import { normalizePixKey } from "@/features/loja/pix";

export const ASSOCIATION_STATUSES = ["pending", "active", "declined", "left"] as const;
export type AssociationStatus = (typeof ASSOCIATION_STATUSES)[number];
export const STATUS_LABELS: Record<AssociationStatus, string> = {
  pending: "Aguardando aprovação",
  active: "Associado",
  declined: "Recusado",
  left: "Desligado",
};

export const DUE_STATUSES = ["informed", "confirmed", "rejected"] as const;
export type DueStatus = (typeof DUE_STATUSES)[number];
export const DUE_LABELS: Record<DueStatus, string> = {
  informed: "Aguardando conferência",
  confirmed: "Confirmada",
  rejected: "Não identificada",
};

export const DOC_KINDS = ["estatuto", "regimento", "ata", "prestacao_contas", "compliance", "outro"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_KIND_LABELS: Record<DocKind, string> = {
  estatuto: "Estatuto",
  regimento: "Regimento interno",
  ata: "Ata de reunião",
  prestacao_contas: "Prestação de contas",
  compliance: "Compliance",
  outro: "Outro",
};

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
export const EXPENSE_CATEGORIES = ["Contas", "Manutenção", "Compras", "Eventos", "Documentação", "Obra", "Outros"] as const;

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));

const money = (required: string) =>
  z
    .string()
    .trim()
    .min(1, required)
    .transform((value, ctx) => {
      const cents = parseBRL(value);
      if (cents === null) ctx.addIssue({ code: "custom", message: "Valor inválido. Exemplo: 50,00" });
      return cents ?? 0;
    });

export const memberIdSchema = z.object({ memberId: z.uuid() });
export const decideMemberSchema = z.object({ memberId: z.uuid(), status: z.enum(["active", "declined", "left"]) });
export const dueIdSchema = z.object({ dueId: z.uuid(), confirm: z.enum(["yes", "no"]) });

/** Mês no formato "AAAA-MM" (campo type=month); vira o primeiro dia do mês. */
export const dueSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Escolha o mês.")
    .transform((value) => `${value}-01`),
  amount: money("Informe o valor pago."),
});

export const entrySchema = z
  .object({
    kind: z.enum(["income", "expense"], { error: "Escolha entrada ou saída." }),
    amount: money("Informe o valor."),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
    category: optionalText(40, "Use até 40 caracteres."),
    description: z.string().trim().min(3, "Descreva em ao menos 3 letras.").max(200, "Use até 200 caracteres."),
  })
  .refine((value) => value.kind === "income" || value.category !== null, {
    path: ["category"],
    message: "Escolha uma categoria para a saída.",
  });

export const reverseSchema = z.object({
  entryId: z.uuid(),
  reason: z.string().trim().min(3, "Informe o motivo.").max(160, "Use até 160 caracteres."),
});

export const settingsSchema = z.object({
  pixKey: z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return null;
      const key = normalizePixKey(value);
      if (key === null) ctx.addIssue({ code: "custom", message: "Chave PIX não reconhecida (e-mail, celular com +55, CPF, CNPJ ou chave aleatória)." });
      return key;
    }),
  pixHolder: optionalText(80, "Use até 80 caracteres."),
  pixInstructions: optionalText(500, "Use até 500 caracteres."),
  monthly: z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return null;
      const cents = parseBRL(value);
      if (cents === null || cents > 100_000_000) ctx.addIssue({ code: "custom", message: "Valor inválido. Exemplo: 50,00" });
      return cents;
    }),
});

export const documentSchema = z.object({
  kind: z.enum(DOC_KINDS, { error: "Escolha o tipo." }),
  title: z.string().trim().min(3, "O título precisa de ao menos 3 letras.").max(120, "Use até 120 caracteres."),
  description: optionalText(500, "Use até 500 caracteres."),
  docDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do documento."),
});

export const removeDocumentSchema = z.object({ documentId: z.uuid() });

/** O arquivo enviado precisa ser PDF de verdade (assinatura "%PDF") e caber no limite. */
export function checkPdf(bytes: Uint8Array): string | null {
  if (bytes.byteLength === 0) return "Escolha um arquivo PDF.";
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) return "O PDF passa de 8 MB.";
  const head = String.fromCharCode(...bytes.slice(0, 5));
  return head === "%PDF-" ? null : "O arquivo não é um PDF válido.";
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use data e hora válidas.");

export const addAssociateSchema = z.object({ memberId: z.uuid("Escolha a pessoa.") });

/** Votação: opções uma por linha (2 a 20, sem repetir). */
export const pollSchema = z
  .object({
    title: z.string().trim().min(3, "Use ao menos 3 letras.").max(140, "Use até 140 caracteres."),
    description: optionalText(2000, "Use até 2000 caracteres."),
    opensAt: localDateTime,
    closesAt: localDateTime,
    maxChoices: z.coerce.number().int().min(1, "Ao menos 1.").max(20, "No máximo 20."),
    options: z
      .string()
      .transform((value) =>
        value
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      )
      .pipe(
        z
          .array(z.string().max(140, "Cada opção com até 140 caracteres."))
          .min(2, "Informe ao menos 2 opções, uma por linha.")
          .max(20, "No máximo 20 opções.")
          .refine((list) => new Set(list.map((item) => item.toLowerCase())).size === list.length, "As opções precisam ser diferentes."),
      ),
  })
  .refine((value) => value.closesAt > value.opensAt, { path: ["closesAt"], message: "O fim precisa ser depois do início." })
  .refine((value) => value.maxChoices <= value.options.length, {
    path: ["maxChoices"],
    message: "Não pode passar o número de opções.",
  });

export const voteSchema = z.object({
  pollId: z.uuid(),
  optionIds: z.array(z.uuid()).min(1, "Escolha uma opção."),
});

export const periodSchema = z
  .object({
    label: z.string().trim().min(3, "Use ao menos 3 letras.").max(60, "Use até 60 caracteres."),
    start: isoDate,
    end: isoDate,
    documentId: z
      .string()
      .transform((value) => (value === "" ? null : value))
      .pipe(z.uuid().nullable()),
    notes: optionalText(500, "Use até 500 caracteres."),
  })
  .refine((value) => value.end >= value.start, { path: ["end"], message: "O fim não pode ser antes do início." });

export const obligationSchema = z.object({
  title: z.string().trim().min(3, "Use ao menos 3 letras.").max(120, "Use até 120 caracteres."),
  description: optionalText(500, "Use até 500 caracteres."),
  dueOn: isoDate,
});
export const obligationIdSchema = z.object({ obligationId: z.uuid() });

export const boardSchema = z
  .object({
    label: z.string().trim().min(3, "Use ao menos 3 letras.").max(80, "Use até 80 caracteres."),
    startsOn: isoDate,
    endsOn: z
      .string()
      .transform((value) => (value === "" ? null : value))
      .pipe(isoDate.nullable()),
    pollId: z
      .string()
      .transform((value) => (value === "" ? null : value))
      .pipe(z.uuid().nullable()),
    seats: z
      .array(
        z.object({
          office: z.string().trim().min(2, "Informe o cargo.").max(60, "Use até 60 caracteres."),
          memberId: z.uuid("Escolha a pessoa."),
          roleKey: z.string().regex(/^([a-z_]{3,40})?$/),
        }),
      )
      .min(1, "Informe ao menos um cargo.")
      .max(30, "No máximo 30 cargos."),
  })
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, { path: ["endsOn"], message: "O fim não pode ser antes do início." });

export type PollState = "agendada" | "aberta" | "encerrada" | "cancelada";
export const POLL_STATE_LABELS: Record<PollState, string> = {
  agendada: "Agendada",
  aberta: "Aberta",
  encerrada: "Encerrada",
  cancelada: "Cancelada",
};
/** Situação de uma votação num instante. */
export function pollState(poll: { opens_at: string; closes_at: string; cancelled: boolean }, now = new Date()): PollState {
  if (poll.cancelled) return "cancelada";
  if (now.getTime() < new Date(poll.opens_at).getTime()) return "agendada";
  if (now.getTime() >= new Date(poll.closes_at).getTime()) return "encerrada";
  return "aberta";
}
