import type { Metadata } from "next";

import { Notice } from "@/components/ui/notice";
import { DocumentsList } from "@/features/associacao/components/association-views";
import { listDocuments } from "@/features/associacao/queries";
import { DOC_KINDS, DOC_KIND_LABELS } from "@/features/associacao/schemas";

export const metadata: Metadata = { title: "Associação: documentos" };

const SECTION_TITLES = {
  estatuto: "Estatuto",
  regimento: "Regimento interno",
  ata: "Atas de reunião",
  prestacao_contas: "Prestação de contas",
  compliance: "Compliance",
  outro: "Outros documentos",
} satisfies Record<(typeof DOC_KINDS)[number], string>;

export default async function AssociationDocumentsPage() {
  const documents = await listDocuments();
  if (documents.length === 0) return <Notice>Nenhum documento publicado ainda.</Notice>;
  return (
    <div className="flex flex-col gap-8">
      {DOC_KINDS.map((kind) => {
        const items = documents.filter((doc) => doc.kind === kind);
        if (items.length === 0) return null;
        return (
          <section key={kind} aria-labelledby={`doc-${kind}`} className="flex flex-col gap-3">
            <h2 id={`doc-${kind}`} className="text-2xl font-semibold">
              {SECTION_TITLES[kind]}
            </h2>
            <DocumentsList documents={items} />
          </section>
        );
      })}
      <p className="text-sm text-sepia-escuro">
        Tipos: {DOC_KINDS.map((kind) => DOC_KIND_LABELS[kind]).join(", ")}. A gestão publica em “Caixa, PIX e documentos”.
      </p>
    </div>
  );
}
