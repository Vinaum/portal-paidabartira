import type { ReactNode } from "react";

type Tone = "info" | "success" | "error";

const tones: Record<Tone, string> = {
  info: "border-sepia bg-papel text-preto",
  success: "border-musgo bg-papel text-preto",
  error: "border-vinho bg-papel text-vinho",
};

const bars: Record<Tone, string> = {
  info: "bg-mostarda",
  success: "bg-musgo",
  error: "bg-vinho",
};

/** Aviso em linha. Erros são anunciados de imediato a leitores de tela. */
export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex gap-3 rounded-xl border px-4 py-3 ${tones[tone]}`}
    >
      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${bars[tone]}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
