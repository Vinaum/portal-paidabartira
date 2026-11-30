import type { ReactNode } from "react";

type SealTone = "verde" | "preto" | "vinho";

const tones: Record<SealTone, string> = {
  verde: "bg-verde/10 text-verde ring-verde/25",
  preto: "bg-preto/[0.07] text-preto ring-preto/20",
  vinho: "bg-vinho/10 text-vinho ring-vinho/25",
};

const stampTones: Record<SealTone, string> = {
  verde: "bg-verde text-papel",
  preto: "bg-preto text-papel",
  vinho: "bg-vinho text-papel",
};

/** Etiqueta de vínculo: categoria, papel e atributo fundador. */
export function Seal({ children, tone = "verde" }: { children: ReactNode; tone?: SealTone }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-0.5 text-sm font-bold ring-1 ring-inset ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/** Situação (de evento, de pedido, de conta): etiqueta preenchida. */
export function Stamp({ children, tone = "vinho" }: { children: ReactNode; tone?: SealTone }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${stampTones[tone]}`}
    >
      {children}
    </span>
  );
}
