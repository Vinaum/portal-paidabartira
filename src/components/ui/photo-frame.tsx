import type { ReactNode } from "react";

/**
 * Foto com legenda, em superfície clara com sombra suave.
 * `tilt` é mantido por compatibilidade e não inclina mais a foto.
 */
export function PhotoFrame({
  children,
  caption,
}: {
  children: ReactNode;
  caption: string;
  tilt?: "left" | "right" | "none";
}) {
  return (
    <figure className="rounded-2xl border border-sepia bg-papel p-2 shadow-foto">
      <div className="aspect-[4/3] overflow-hidden rounded-xl bg-creme">{children}</div>
      <figcaption className="mt-2 px-1 pb-1 text-center text-sm text-sepia-escuro">{caption}</figcaption>
    </figure>
  );
}

/** Espaço reservado, claramente identificado, enquanto não há foto real. */
export function PhotoPlaceholder({ label }: { label: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-campo p-4 text-center">
      <span className="text-sm font-semibold text-sepia-escuro">[{label}]</span>
    </div>
  );
}
