import type { ReactNode } from "react";

/**
 * Moldura das páginas: o menu (`header`) e o conteúdo (`children`, com rodapé).
 * Em telas largas, a barra lateral de integrantes fica à esquerda, na mesma linha
 * do conteúdo; o cabeçalho público ocupa a linha inteira (basis-full) e o conteúdo
 * vem embaixo. O conteúdo tem base de 100% - 16rem: cabe ao lado da barra (16rem),
 * mas não ao lado do cabeçalho de largura total, e por isso desce para a linha seguinte.
 * content-start evita que a linha do cabeçalho estique.
 * Nada fica sobreposto: é fluxo normal, sem posição fixa.
 */
export function AppFrame({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row lg:flex-wrap lg:content-start">
      {header}
      <div className="flex min-w-0 flex-1 flex-col lg:min-h-screen lg:basis-[calc(100%-16rem)]">{children}</div>
    </div>
  );
}
