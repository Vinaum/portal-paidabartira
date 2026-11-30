import type { Metadata } from "next";
import Link from "next/link";

import { Notice } from "@/components/ui/notice";
import { listActiveAssociates } from "@/features/associacao/queries";
import { formatDay } from "@/lib/format";

export const metadata: Metadata = { title: "Associação: associados" };

export default async function AssociatesPage() {
  const associates = await listActiveAssociates();
  return (
    <section aria-labelledby="ativos" className="flex flex-col gap-4">
      <h2 id="ativos" className="text-2xl font-semibold">
        Associados ativos ({associates.length})
      </h2>
      {associates.length === 0 ? (
        <Notice>Nenhum associado ativo.</Notice>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {associates.map((associate) => (
            <li key={associate.member_id} className="flex items-baseline justify-between gap-3 rounded-2xl border border-sepia bg-papel p-3">
              <Link href={`/diretorio/${associate.member_id}`} className="font-semibold underline-offset-4 hover:underline">
                {associate.display_name}
              </Link>
              {associate.joined_on ? (
                <span className="rotulo text-sepia-escuro">desde {formatDay(associate.joined_on)}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
