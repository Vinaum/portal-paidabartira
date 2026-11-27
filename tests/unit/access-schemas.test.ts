import { describe, expect, it } from "vitest";

import { invitationSchema, reviewRequestSchema } from "@/features/acesso/schemas";

const id = "10000000-0000-4000-8000-000000000001";

describe("reviewRequestSchema", () => {
  it("aprovação exige categoria válida", () => {
    const base = { action: "approve", requestId: id, isFounder: false, role: "membro", adminNotes: "" };
    expect(reviewRequestSchema.safeParse(base).success).toBe(false);
    expect(reviewRequestSchema.safeParse({ ...base, category: "dono" }).success).toBe(false);
    expect(reviewRequestSchema.safeParse({ ...base, category: "ex_morador" }).success).toBe(true);
  });

  it("recusa ação desconhecida e papel inexistente", () => {
    expect(reviewRequestSchema.safeParse({ action: "delete", requestId: id, adminNotes: "" }).success).toBe(false);
    expect(
      reviewRequestSchema.safeParse({
        action: "approve", requestId: id, category: "agregado", isFounder: false, role: "dono", adminNotes: "",
      }).success,
    ).toBe(false);
  });

  it("pedido de informações exige texto", () => {
    expect(
      reviewRequestSchema.safeParse({ action: "request_info", requestId: id, infoRequest: "", adminNotes: "" }).success,
    ).toBe(false);
  });
});

describe("invitationSchema", () => {
  it("só aceita os modos previstos e um id válido", () => {
    expect(invitationSchema.safeParse({ requestId: id, mode: "link" }).success).toBe(true);
    expect(invitationSchema.safeParse({ requestId: id, mode: "sms" }).success).toBe(false);
    expect(invitationSchema.safeParse({ requestId: "1", mode: "email" }).success).toBe(false);
  });
});
