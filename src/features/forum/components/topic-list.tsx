import Link from "next/link";

import { Stamp } from "@/components/ui/seal";
import { formatDateTime } from "@/lib/format";

import type { ForumTopicSummary } from "../queries";

/** Lista de tópicos: novidades, fixados e fechados marcados com selo e texto. */
export function TopicList({
  topics,
  categoryNames,
}: {
  topics: ForumTopicSummary[];
  /** Quando informado, mostra a categoria de cada tópico (lista geral e busca). */
  categoryNames?: Map<string, string>;
}) {
  return (
    <ul className="flex flex-col divide-y divide-sepia rounded-2xl border border-sepia bg-papel">
      {topics.map((topic) => (
        <li key={topic.id} className="flex flex-col gap-1 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {topic.isUnread ? <Stamp tone="verde">Novo</Stamp> : null}
            {topic.isPinned ? <Stamp tone="preto">Fixado</Stamp> : null}
            {topic.isLocked ? <Stamp tone="preto">Fechado</Stamp> : null}
            {topic.isHidden ? <Stamp tone="vinho">Oculto</Stamp> : null}
            <Link
              href={`/forum/t/${topic.id}`}
              className={`text-xl underline-offset-4 hover:underline ${topic.isUnread ? "font-bold" : "font-semibold"}`}
            >
              {topic.title}
            </Link>
          </div>
          <p className="rotulo text-sepia-escuro">
            {categoryNames?.get(topic.categoryId) ? `${categoryNames.get(topic.categoryId)} · ` : ""}
            {topic.authorName} · {topic.postCount} {topic.postCount === 1 ? "mensagem" : "mensagens"} · última em{" "}
            {formatDateTime(topic.lastPostAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}
