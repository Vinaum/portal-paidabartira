import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { CategoryForm } from "@/features/forum/components/forum-forms";
import { listCategories } from "@/features/forum/queries";
import { requirePermission } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Editar categoria" };

export default async function EditCategoryPage({ params }: PageProps<"/admin/forum/[id]">) {
  await requirePermission(PERMISSIONS.forumManage);
  const { id } = await params;
  const category = (await listCategories()).find((item) => item.id === id);
  if (!category) notFound();
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Categorias do fórum" title={category.name} />
      <p>
        <Link href="/admin/forum" className="underline underline-offset-4">
          Voltar às categorias
        </Link>
      </p>
      <Card>
        <CategoryForm
          category={{
            id: category.id,
            name: category.name,
            description: category.description ?? "",
            position: String(category.position),
            isActive: category.isActive,
          }}
        />
      </Card>
    </div>
  );
}
