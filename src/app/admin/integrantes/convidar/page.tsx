import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { InviteMemberForm } from "@/features/acesso/components/review-forms";
import { requirePermission } from "@/lib/auth/session";
import { PERMISSIONS, type MemberRole } from "@/lib/permissions";

export const metadata: Metadata = { title: "Convidar integrante" };

export default async function InviteMemberPage() {
  const viewer = await requirePermission(PERMISSIONS.requestsReview);
  // Só oferece os papéis que esta pessoa pode conceder; o banco confere de novo.
  const assignableRoles: MemberRole[] = ["membro"];
  if (viewer.permissions.includes(PERMISSIONS.membersAssignModerator)) assignableRoles.push("moderador");
  if (viewer.role === "superadmin") assignableRoles.push("administrador", "superadmin");
  return (
    <div className="flex flex-col gap-6">
      <p>
        <Link href="/admin/solicitacoes" className="font-semibold underline">
          ← Solicitações e convites
        </Link>
      </p>
      <SectionHeading as="h1" kicker="Administração" title="Convidar integrante" />
      <p className="max-w-prose">
        Para quem você já conhece e não precisa pedir acesso. A pessoa recebe um link para criar a senha; a conta só
        passa a existir quando ela aceita.
      </p>
      <Card>
        <InviteMemberForm assignableRoles={assignableRoles} />
      </Card>
    </div>
  );
}
