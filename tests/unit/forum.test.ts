import { describe, expect, it } from "vitest";

import { categorySchema, moderateSchema, normalizeQuery, replySchema, slugify, topicSchema } from "@/features/forum/schemas";

const uuid = "8f6a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

describe("fórum", () => {
  it("valida tópico e resposta", () => {
    expect(topicSchema.safeParse({ categoryId: uuid, title: "Churrasco", body: "Quem vem?" }).success).toBe(true);
    expect(topicSchema.safeParse({ categoryId: "", title: "Churrasco", body: "Quem vem?" }).success).toBe(false);
    expect(topicSchema.safeParse({ categoryId: uuid, title: "Oi", body: "x" }).success).toBe(false);
    expect(replySchema.safeParse({ topicId: uuid, body: "   " }).success).toBe(false);
    expect(replySchema.safeParse({ topicId: uuid, body: "x".repeat(10001) }).success).toBe(false);
  });

  it("aceita só ações de moderação conhecidas", () => {
    expect(moderateSchema.safeParse({ topicId: uuid, action: "lock", reason: "" }).success).toBe(true);
    expect(moderateSchema.safeParse({ topicId: uuid, action: "delete", reason: "" }).success).toBe(false);
  });

  it("gera o endereço da categoria sem acento", () => {
    expect(slugify("Vagas & Estágios")).toBe("vagas-estagios");
    expect(slugify("  Ex-moradores!  ")).toBe("ex-moradores");
  });

  it("valida a categoria", () => {
    expect(categorySchema.safeParse({ categoryId: "", name: "Geral", description: "", position: "10", isActive: true }).success).toBe(true);
    expect(categorySchema.safeParse({ categoryId: "", name: "G", description: "", position: "10", isActive: true }).success).toBe(false);
    expect(categorySchema.safeParse({ categoryId: "", name: "Geral", description: "", position: "1000", isActive: true }).success).toBe(false);
  });

  it("normaliza a busca", () => {
    expect(normalizeQuery("  república ")).toBe("república");
    expect(normalizeQuery("   ")).toBeNull();
    expect(normalizeQuery(undefined)).toBeNull();
    expect(normalizeQuery("a".repeat(200))?.length).toBe(80);
  });
});
