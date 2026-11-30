"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/associacao", label: "Contas" },
  { href: "/associacao/compliance", label: "Compliance" },
  { href: "/associacao/documentos", label: "Documentos" },
  { href: "/associacao/associados", label: "Associados" },
  { href: "/associacao/votacoes", label: "Votações" },
  { href: "/associacao/diretoria", label: "Diretoria" },
] as const;

export function AssociationNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Seções da Associação" className="border-b-2 border-sepia">
      <ul className="flex flex-wrap gap-x-6 gap-y-2 pb-2">
        {TABS.map((tab) => {
          const active = tab.href === "/associacao" ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={active ? "font-bold underline underline-offset-8" : "underline-offset-8 hover:underline"}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
