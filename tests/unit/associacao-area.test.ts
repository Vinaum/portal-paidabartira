import { describe, expect, it } from "vitest";

import { boardSchema, periodSchema, pollSchema, pollState } from "@/features/associacao/schemas";

const id = "8f6a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const poll = {
  title: "Eleição 2027",
  description: "",
  opensAt: "2026-12-01T09:00",
  closesAt: "2026-12-10T18:00",
  maxChoices: "1",
  options: "Chapa A\nChapa B\n\n",
};

describe("área da Associação", () => {
  it("lê as opções da votação, uma por linha", () => {
    const parsed = pollSchema.parse(poll);
    expect(parsed.options).toEqual(["Chapa A", "Chapa B"]);
    expect(pollSchema.safeParse({ ...poll, options: "Só uma" }).success).toBe(false);
    expect(pollSchema.safeParse({ ...poll, options: "Chapa A\nchapa a" }).success).toBe(false);
    expect(pollSchema.safeParse({ ...poll, closesAt: "2026-11-30T09:00" }).success).toBe(false);
    expect(pollSchema.safeParse({ ...poll, maxChoices: "3" }).success).toBe(false);
  });

  it("calcula a situação da votação", () => {
    const base = { opens_at: "2026-12-01T12:00:00Z", closes_at: "2026-12-10T21:00:00Z", cancelled: false };
    expect(pollState(base, new Date("2026-11-30T00:00:00Z"))).toBe("agendada");
    expect(pollState(base, new Date("2026-12-05T00:00:00Z"))).toBe("aberta");
    expect(pollState(base, new Date("2026-12-10T21:00:00Z"))).toBe("encerrada");
    expect(pollState({ ...base, cancelled: true }, new Date("2026-12-05T00:00:00Z"))).toBe("cancelada");
  });

  it("valida o período de contas e a diretoria", () => {
    expect(periodSchema.safeParse({ label: "Janeiro", start: "2026-01-01", end: "2026-01-31", documentId: "", notes: "" }).success).toBe(true);
    expect(periodSchema.safeParse({ label: "Janeiro", start: "2026-02-01", end: "2026-01-31", documentId: "", notes: "" }).success).toBe(false);
    const board = { label: "Chapa A", startsOn: "2027-01-01", endsOn: "", pollId: "", seats: [{ office: "Presidente", memberId: id, roleKey: "presidente" }] };
    expect(boardSchema.safeParse(board).success).toBe(true);
    expect(boardSchema.safeParse({ ...board, seats: [] }).success).toBe(false);
    expect(boardSchema.safeParse({ ...board, endsOn: "2026-01-01" }).success).toBe(false);
  });
});
