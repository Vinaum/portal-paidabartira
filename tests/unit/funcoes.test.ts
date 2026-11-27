import { describe, expect, it } from "vitest";

import { assignSchema, assignmentStatus } from "@/features/funcoes/schemas";

const base = {
  organizationId: "8f6a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b",
  roleKey: "tesoureiro",
  memberId: "1f6a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b",
  startsOn: "2026-11-26",
  endsOn: "",
};

describe("funções por organização", () => {
  it("valida a atribuição", () => {
    expect(assignSchema.safeParse(base).success).toBe(true);
    expect(assignSchema.safeParse({ ...base, endsOn: "2026-12-31" }).success).toBe(true);
    expect(assignSchema.safeParse({ ...base, endsOn: "2026-11-01" }).success).toBe(false);
    expect(assignSchema.safeParse({ ...base, memberId: "" }).success).toBe(false);
    expect(assignSchema.safeParse({ ...base, roleKey: "Tesoureiro!" }).success).toBe(false);
  });

  it("calcula a situação no dia", () => {
    const today = "2026-11-26";
    expect(assignmentStatus({ startsOn: "2026-11-01", endsOn: null, revokedAt: null }, today)).toBe("ativa");
    expect(assignmentStatus({ startsOn: "2026-11-26", endsOn: "2026-11-26", revokedAt: null }, today)).toBe("ativa");
    expect(assignmentStatus({ startsOn: "2026-12-01", endsOn: null, revokedAt: null }, today)).toBe("futura");
    expect(assignmentStatus({ startsOn: "2026-11-01", endsOn: "2026-11-25", revokedAt: null }, today)).toBe("encerrada");
    expect(assignmentStatus({ startsOn: "2026-11-26", endsOn: "2026-11-26", revokedAt: "2026-11-26T12:00:00Z" }, today)).toBe("encerrada");
  });
});
