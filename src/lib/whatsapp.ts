/**
 * Links do WhatsApp ("clique para conversar"): abrem o app com a mensagem pronta.
 * Nada é enviado pelo portal; quem clica escolhe enviar ou não.
 */

/** Número só com dígitos e código do país. Sem código, supõe Brasil (55). Inválido: null. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const raw = phone.trim();
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (raw.startsWith("+") || raw.startsWith("00")) {
    digits = digits.replace(/^00/, "");
  } else if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  return digits.length >= 12 && digits.length <= 15 ? digits : null;
}

/** Link wa.me com a mensagem. Sem número válido, abre o WhatsApp para escolher o contato. */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  const number = whatsappNumber(phone);
  return `https://wa.me/${number ?? ""}?text=${encodeURIComponent(text)}`;
}

export function inviteMessage(fullName: string, url: string): string {
  const firstName = fullName.trim().split(/\s+/)[0] ?? "";
  return (
    `Olá${firstName ? `, ${firstName}` : ""}! Você foi convidado(a) para o portal da República Paidabartira. ` +
    `Crie sua senha por este link (é só seu e vale por tempo limitado): ${url}`
  );
}
