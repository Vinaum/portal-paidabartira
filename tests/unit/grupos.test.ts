import { describe, expect, it } from "vitest";

import { groupFundSchema, groupSchema, memberActionSchema } from "@/features/grupos/schemas";

const id = "8f6a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

describe("grupos", () => {
  it("valida o grupo", () => {
    expect(groupSchema.parse({ groupId: "", name: " Turma 06 ", description: "" })).toEqual({
      groupId: null,
      name: "Turma 06",
      description: null,
    });
    expect(groupSchema.safeParse({ groupId: "", name: "AB", description: "" }).success).toBe(false);
    expect(groupSchema.safeParse({ groupId: "x", name: "Turma", description: "" }).success).toBe(false);
  });

  it("exige pessoa e grupo válidos", () => {
    expect(memberActionSchema.safeParse({ groupId: id, memberId: "" }).success).toBe(false);
    expect(memberActionSchema.safeParse({ groupId: id, memberId: id }).success).toBe(true);
  });

  it("valida a caixinha do grupo", () => {
    expect(groupFundSchema.safeParse({ groupId: id, name: "Vaquinha", description: "" }).success).toBe(true);
    expect(groupFundSchema.safeParse({ groupId: id, name: "V", description: "" }).success).toBe(false);
  });
});
