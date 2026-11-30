import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SectionHeading } from "@/components/ui/section-heading";
import { TopicList } from "@/features/forum/components/topic-list";
import { getCategoryBySlug, listTopics } from "@/features/forum/queries";
import { requireActiveMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Fórum" };

export default async function ForumCategoryPage({ params }: PageProps<"/forum/c/[slug]">) {
  await requireActiveMember();
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();
  const topics = await listTopics({ categoryId: category.id });
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Fórum" title={category.name} />
      {category.description ? <p className="max-w-prose">{category.description}</p> : null}
      {!category.isActive ? <Notice>Categoria inativa: só quem gerencia o fórum a vê.</Notice> : null}
      {category.groupId ? (
        <Notice>
          Fórum fechado do grupo: só quem participa vê.{" "}
          <Link href={`/grupos/${category.groupId}`} className="font-semibold underline">
            Ver o grupo
          </Link>
        </Notice>
      ) : null}
      <p>
        <Link href="/forum" className="underline underline-offset-4">
          Voltar ao fórum
        </Link>
      </p>
      {category.isActive ? (
        <div>
          <ButtonLink href={`/forum/novo?categoria=${category.slug}`}>Abrir tópico aqui</ButtonLink>
        </div>
      ) : null}
      {topics.length === 0 ? <Notice>Nenhum tópico nesta categoria ainda.</Notice> : <TopicList topics={topics} />}
    </div>
  );
}
