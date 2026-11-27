import { describe, expect, it } from "vitest";

import { inviteMessage, whatsappNumber, whatsappUrl } from "@/lib/whatsapp";

describe("WhatsApp", () => {
  it("normaliza números brasileiros e internacionais", () => {
    expect(whatsappNumber("(19) 99999-0000")).toBe("5519999990000");
    expect(whatsappNumber("19 3333-0000")).toBe("551933330000");
    expect(whatsappNumber("+55 19 99999-0000")).toBe("5519999990000");
    expect(whatsappNumber("+351 912 345 678")).toBe("351912345678");
    expect(whatsappNumber("0044 7700 900123")).toBe("447700900123");
    expect(whatsappNumber("123")).toBeNull();
    expect(whatsappNumber("")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });

  it("monta o link com a mensagem codificada", () => {
    expect(whatsappUrl("19 99999-0000", "Oi & tchau")).toBe("https://wa.me/5519999990000?text=Oi%20%26%20tchau");
    expect(whatsappUrl(null, "Oi")).toBe("https://wa.me/?text=Oi");
  });

  it("mensagem de convite usa o primeiro nome e o link", () => {
    const text = inviteMessage("  Ana Álvares de Souza ", "https://exemplo/x");
    expect(text.startsWith("Olá, Ana!")).toBe(true);
    expect(text.endsWith("https://exemplo/x")).toBe(true);
  });
});
