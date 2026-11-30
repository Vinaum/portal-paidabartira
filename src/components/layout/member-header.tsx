import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { CartIcon, CartIndicator } from "@/features/loja/components/cart-indicator";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import type { CurrentMember } from "@/lib/auth/session";
import { PERMISSIONS, canAccessAdmin } from "@/lib/permissions";
import { site } from "@/config/site";

import { LogoSeal } from "./logo-seal";
import { SideLink, SidebarFrame } from "./sidebar";

type Item = { href: string; label: string };

const COMMUNITY: Item[] = [
  { href: "/agenda", label: "Agenda" },
  { href: "/forum", label: "Fórum" },
  { href: "/grupos", label: "Grupos" },
  { href: "/historias", label: "Histórias" },
  { href: "/museu", label: "Museu" },
  { href: "/diretorio", label: "Membros" },
];
const ASSOCIATION: Item = { href: "/associacao", label: "Associação" };
const SHOP: Item[] = [
  { href: "/loja", label: "Loja" },
  { href: "/pedidos", label: "Meus pedidos" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="rotulo px-3 pb-1 text-verde-claro">{title}</p>
      {children}
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Menu das áreas restritas: barra lateral verde (no topo, em telas estreitas).
 * É o mesmo em todas as páginas para quem está logado; os atalhos dependem das permissões.
 * Fica ao lado do conteúdo dentro de `AppFrame` (em telas largas), sem sobrepor a página.
 */
export function MemberHeader({ member, area }: { member: CurrentMember; area: "membros" | "admin" }) {
  // A área da Associação só aparece para associados e para quem a gerencia.
  const communityItems =
    member.isAssociate || member.permissions.includes(PERMISSIONS.associationManage)
      ? [...COMMUNITY, ASSOCIATION]
      : COMMUNITY;
  return (
    <header className="menu-integrantes bg-verde text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:self-start lg:overflow-y-auto">
      <SidebarFrame
        top={
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <Link href="/painel" className="flex min-w-0 items-center gap-3">
              <span className="rounded-full bg-papel p-0.5">
                <LogoSeal size={38} />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-display text-lg font-extrabold leading-tight tracking-tight">
                  {site.name}
                </span>
                <span className="block text-xs text-verde-claro">
                  {area === "admin" ? "Administração" : "Portal da República"}
                </span>
              </span>
            </Link>
            <span className="text-white">
              <Suspense fallback={<CartIcon level={0} />}>
                <CartIndicator />
              </Suspense>
            </span>
          </div>
        }
      >
        <nav aria-label="Área restrita" className="flex flex-col gap-5">
          <div className="flex flex-col gap-0.5">
            <SideLink href="/painel">Painel</SideLink>
          </div>
          <Section title="Comunidade">
            {communityItems.map((item) => (
              <SideLink key={item.href} href={item.href}>
                {item.label}
              </SideLink>
            ))}
          </Section>
          <Section title="Loja">
            {SHOP.map((item) => (
              <SideLink key={item.href} href={item.href}>
                {item.label}
              </SideLink>
            ))}
          </Section>
          <Section title="Gestão">
            <SideLink href="/financeiro">Caixinha</SideLink>
            {canAccessAdmin(member.permissions) ? <SideLink href="/admin">Administração</SideLink> : null}
          </Section>
        </nav>

        <div className="mt-auto flex flex-col gap-3 rounded-xl bg-preto/20 p-3">
          <Link href="/perfil" className="flex items-center gap-3 rounded-lg hover:opacity-90">
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-mostarda text-sm font-extrabold text-preto"
            >
              {initials(member.displayName)}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-bold">{member.displayName}</span>
              <span className="block text-xs text-verde-claro">Meu perfil</span>
            </span>
          </Link>
          <SignOutButton variant="sobreVerde" />
        </div>
      </SidebarFrame>
    </header>
  );
}
