import { Suspense } from "react";

import { getCurrentMember } from "@/lib/auth/session";

import { MemberHeader } from "./member-header";
import { PublicHeader } from "./public-chrome";

/**
 * Cabeçalho das páginas públicas. Quem está logado (integrante ativo) vê o mesmo
 * menu da área de integrantes, para o menu não mudar ao abrir Museu, Loja,
 * Eventos ou Comunicados. Visitantes veem o cabeçalho público, que também é o
 * que aparece enquanto a sessão é conferida (a página continua pré-renderizada).
 */
export function SiteHeader() {
  return (
    <Suspense fallback={<PublicHeader />}>
      <SessionAwareHeader />
    </Suspense>
  );
}

async function SessionAwareHeader() {
  let member = null;
  try {
    member = await getCurrentMember();
  } catch {
    member = null;
  }
  if (member && member.status === "active") return <MemberHeader member={member} area="membros" />;
  return <PublicHeader />;
}
