import type { Metadata } from "next";
import Link from "next/link";

import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { SectionHeading } from "@/components/ui/section-heading";
import { ForumSearch } from "@/features/forum/components/forum-search";
import { TopicList } from "@/features/forum/components/topic-list";
import { listCategories, listTopics } from "@/features/forum/queries";
import { normalizeQuery } from "@/features/forum/schemas";
import { requireActiveMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Fórum" };

export default async function ForumPage({ searchParams }: PageProps<"/forum">) {
  await requireActiveMember();
  const params = await searchParams;
  const query = normalizeQuery(params.q);
  const allCategories = (await listCategories()).filter((category) => category.isActive);
  const categories = allCategories.filter((category) => !category.groupId);
  const groupCategories = allCategories.filter((category) => category.groupId);
  const categoryNames = new Map(allCategories.map((category) => [category.id, category.name]));
  const topics = await listTopics({ query, limit: query ? 100 : 200 });

  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Área de integrantes" title="Fórum" />
      <p className="max-w-prose">Conversas entre quem mora, já morou e é agregado. Só integrantes leem e escrevem.</p>
      {params.apagado === "1" ? <Notice tone="success">Tópico apagado.</Notice> : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <ButtonLink href="/forum/novo">Abrir tópico</ButtonLink>
        <ForumSearch defaultValue={query ?? ""} />
      </div>

      {query ? (
        <section aria-labelledby="resultados" className="flex flex-col gap-3">
          <h2 id="resultados" className="text-2xl font-semibold">
            {topics.length === 0
              ? `Nada encontrado para “${query}”`
              : `${topics.length} ${topics.length === 1 ? "tópico" : "tópicos"} com “${query}”`}
          </h2>
          <p>
            <Link href="/forum" className="underline underline-offset-4">
              Limpar busca
            </Link>
          </p>
          {topics.length > 0 ? <TopicList topics={topics} categoryNames={categoryNames} /> : null}
        </section>
      ) : (
        <>
          <section aria-labelledby="categorias" className="flex flex-col gap-3">
            <h2 id="categorias" className="text-2xl font-semibold">
              Categorias
            </h2>
            {categories.length === 0 ? <Notice>Nenhuma categoria ainda.</Notice> : null}
            <ul className="grid gap-4 sm:grid-cols-2">
              {categories.map((category) => {
                const inCategory = topics.filter((topic) => topic.categoryId === category.id);
                const unread = inCategory.filter((topic) => topic.isUnread).length;
                return (
                  <li key={category.id}>
                    <Card className="flex h-full flex-col gap-1">
                      <h3 className="text-xl font-semibold">
                        <Link href={`/forum/c/${category.slug}`} className="underline-offset-4 hover:underline">
                          {category.name}
                        </Link>
                      </h3>
                      {category.description ? <p>{category.description}</p> : null}
                      <p className="rotulo text-sepia-escuro">
                        {inCategory.length} {inCategory.length === 1 ? "tópico" : "tópicos"}
                        {unread > 0 ? ` · ${unread} com novidades` : ""}
                      </p>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>

          {groupCategories.length > 0 ? (
            <section aria-labelledby="grupos" className="flex flex-col gap-3">
              <h2 id="grupos" className="text-2xl font-semibold">
                Fóruns dos seus grupos
              </h2>
              <p className="text-sm text-sepia-escuro">Só quem participa de cada grupo vê.</p>
              <ul className="grid gap-4 sm:grid-cols-2">
                {groupCategories.map((category) => {
                  const inCategory = topics.filter((topic) => topic.categoryId === category.id);
                  const unread = inCategory.filter((topic) => topic.isUnread).length;
                  return (
                    <li key={category.id}>
                      <Card className="flex h-full flex-col gap-1">
                        <h3 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
                          <Link href={`/forum/c/${category.slug}`} className="underline-offset-4 hover:underline">
                            {category.name}
                          </Link>
                          <Stamp tone="verde">Grupo</Stamp>
                        </h3>
                        <p className="rotulo text-sepia-escuro">
                          {inCategory.length} {inCategory.length === 1 ? "tópico" : "tópicos"}
                          {unread > 0 ? ` · ${unread} com novidades` : ""}
                        </p>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="recentes" className="flex flex-col gap-3">
            <h2 id="recentes" className="text-2xl font-semibold">
              Movimentados recentemente
            </h2>
            {topics.length === 0 ? (
              <Notice>Nenhum tópico ainda. Que tal abrir o primeiro?</Notice>
            ) : (
              <TopicList
                topics={[...topics].sort((a, b) => b.lastPostAt.localeCompare(a.lastPostAt)).slice(0, 10)}
                categoryNames={categoryNames}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
