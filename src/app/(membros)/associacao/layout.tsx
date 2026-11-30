import { notFound } from "next/navigation";

import { ButtonLink } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { AssociationNav } from "@/features/associacao/components/association-nav";
import { requireActiveMember } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions";

/**
 * Área da Associação: só associados ativos e quem a gerencia. Para os demais, a
 * área não existe (404); o banco também nega cada leitura.
 */
export default async function AssociationLayout({ children }: LayoutProps<"/associacao">) {
  const member = await requireActiveMember();
  const isManager = member.permissions.includes(PERMISSIONS.associationManage);
  if (!member.isAssociate && !isManager) notFound();
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Área dos associados" title="Associação" />
      {isManager ? (
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/admin/associacao" variant="dark">
            Associados e mensalidades
          </ButtonLink>
          <ButtonLink href="/admin/associacao/caixa" variant="outline">
            Caixa, PIX e documentos
          </ButtonLink>
        </div>
      ) : null}
      <AssociationNav />
      {children}
    </div>
  );
}
