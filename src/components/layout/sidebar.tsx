"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";

function isCurrent(pathname: string, href: string, exact = false) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** Link da barra lateral; destaca a página atual. */
export function SideLink({ href, children, exact = false }: { href: string; children: ReactNode; exact?: boolean }) {
  const pathname = usePathname();
  const current = isCurrent(pathname, href, exact);
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`flex min-h-10 items-center rounded-lg px-3 py-2 font-semibold transition-colors ${
        current ? "bg-papel/15 text-papel" : "text-papel/85 hover:bg-papel/10 hover:text-papel"
      }`}
    >
      {children}
    </Link>
  );
}

/**
 * Moldura da barra lateral. Em telas largas fica sempre aberta, presa à esquerda;
 * em telas estreitas vira uma barra no topo com o botão "Menu", que abre a mesma lista.
 * Trocar de página fecha o menu (compara a rota em que ele foi aberto, sem efeito).
 */
export function SidebarFrame({ top, children }: { top: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const isOpen = openedAt === pathname;
  const panelId = useId();
  return (
    <>
      <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:pt-6">
        {top}
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setOpenedAt(isOpen ? null : pathname)}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-verde-claro/60 px-3 font-bold text-papel hover:bg-papel/10 lg:hidden"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {isOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          Menu
        </button>
      </div>
      <div id={panelId} className={`${isOpen ? "flex" : "hidden"} flex-1 flex-col gap-6 px-3 pb-4 lg:flex`}>
        {children}
      </div>
    </>
  );
}
