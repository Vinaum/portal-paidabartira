import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { Stamp } from "@/components/ui/seal";
import { CategoryForm } from "@/features/forum/components/forum-forms";
import { listCategories } from "@/features/forum/queries";
import { requirePermission } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Categorias do fórum" };

export default async function AdminForumPage() {
  await requirePermission(PERMISSIONS.forumManage);
  // Categorias de grupo acompanham o grupo e não aparecem aqui.
  const categories = (await listCategories()).filter((category) => !category.groupId);
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Administração" title="Categorias do fórum" />
      <p className="max-w-prose">
        A ordem define a posição na página do fórum (menor primeiro). Categoria inativa some para os integrantes, mas os
        tópicos dela são preservados. A moderação dos tópicos é feita na própria página de cada tópico.
      </p>
      <ul className="flex flex-col divide-y divide-sepia rounded-2xl border border-sepia bg-papel">
        {categories.map((category) => (
          <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="flex flex-wrap items-center gap-2">
              <strong>{category.name}</strong>
              <span className="rotulo text-sepia-escuro">ordem {category.position}</span>
              {!category.isActive ? <Stamp tone="vinho">Inativa</Stamp> : null}
            </span>
            <span className="flex gap-4">
              <Link href={`/forum/c/${category.slug}`} className="underline underline-offset-4">
                Ver
              </Link>
              <Link href={`/admin/forum/${category.id}`} className="underline underline-offset-4">
                Editar <span className="sr-only">{category.name}</span>
              </Link>
            </span>
          </li>
        ))}
      </ul>
      <Card className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Nova categoria</h2>
        <CategoryForm />
      </Card>
    </div>
  );
}
