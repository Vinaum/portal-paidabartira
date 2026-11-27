import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { SectionHeading } from "@/components/ui/section-heading";
import { NewTopicForm } from "@/features/forum/components/forum-forms";
import { listCategories } from "@/features/forum/queries";
import { requireActiveMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Abrir tópico" };

export default async function NewTopicPage({ searchParams }: PageProps<"/forum/novo">) {
  await requireActiveMember();
  const { categoria } = await searchParams;
  const categories = (await listCategories()).filter((category) => category.isActive);
  const preselected = categories.find((category) => category.slug === categoria)?.id ?? "";
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Fórum" title="Abrir tópico" />
      <p>
        <Link href="/forum" className="underline underline-offset-4">
          Voltar ao fórum
        </Link>
      </p>
      {categories.length === 0 ? (
        <Notice>Ainda não há categorias. Peça a um administrador para criar.</Notice>
      ) : (
        <Card>
          <NewTopicForm
            categories={categories.map((category) => ({ id: category.id, name: category.name }))}
            defaultCategoryId={preselected}
          />
        </Card>
      )}
    </div>
  );
}
