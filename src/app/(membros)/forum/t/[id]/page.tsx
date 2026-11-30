/* eslint-disable @next/next/no-img-element -- endereço assinado e temporário. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Card } from "@/components/ui/card";
import { DeleteForm } from "@/components/ui/delete-form";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { SectionHeading } from "@/components/ui/section-heading";
import { deleteTopic } from "@/features/forum/actions";
import {
  DeletePostForm,
  EditTitleForm,
  HidePostForm,
  ModerationForms,
  ReplyForm,
} from "@/features/forum/components/forum-forms";
import { canModerateTopic, getTopic, listPosts, markTopicRead } from "@/features/forum/queries";
import { requireActiveMember } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Tópico do fórum" };

export default async function TopicPage({ params, searchParams }: PageProps<"/forum/t/[id]">) {
  const member = await requireActiveMember();
  const { id } = await params;
  const { foto } = await searchParams;
  const topic = await getTopic(id);
  if (!topic) notFound();
  const posts = await listPosts(topic.id);
  // Depois de ler as mensagens: o tópico deixa de aparecer como novidade.
  await markTopicRead(topic.id);

  const isAuthor = topic.authorId === member.id;
  // Moderação geral nas categorias comuns; responsáveis do grupo na categoria do grupo.
  const canModerate = await canModerateTopic(topic.id);
  const othersReplied = posts.some((post) => post.authorId !== member.id);
  const hasOpening = posts.some((post) => post.isOpening);

  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker={topic.category ? `Fórum · ${topic.category.name}` : "Fórum"} title={topic.title} />
      <p>
        <Link
          href={topic.category ? `/forum/c/${topic.category.slug}` : "/forum"}
          className="underline underline-offset-4"
        >
          Voltar {topic.category ? `a ${topic.category.name}` : "ao fórum"}
        </Link>
      </p>
      <div className="flex flex-wrap gap-2">
        {topic.isPinned ? <Stamp tone="preto">Fixado</Stamp> : null}
        {topic.isLocked ? <Stamp tone="preto">Fechado</Stamp> : null}
        {topic.isHidden ? <Stamp tone="vinho">Oculto</Stamp> : null}
      </div>
      {foto === "erro" ? (
        <Notice tone="error">O tópico foi aberto, mas alguma foto não entrou. Use “Editar” na sua mensagem para anexar de novo.</Notice>
      ) : null}
      {topic.isHidden ? (
        <Notice>
          Este tópico está oculto pela moderação e só aparece para quem o abriu e para a moderação.
          {topic.hiddenReason ? ` Motivo: ${topic.hiddenReason}` : ""}
        </Notice>
      ) : null}
      {!hasOpening ? <Notice>A mensagem de abertura foi removida.</Notice> : null}

      <ol className="flex flex-col gap-4" aria-label="Mensagens">
        {posts.map((post) => {
          const mine = post.authorId === member.id;
          return (
            <li key={post.id} id={`m-${post.id}`}>
              <Card className="flex flex-col gap-3">
                <p className="rotulo text-sepia-escuro">
                  <strong className="text-preto">{post.authorName}</strong> · {formatDateTime(post.createdAt)}
                  {post.editedAt ? " · editada" : ""}
                </p>
                {post.isHidden ? (
                  <div>
                    <Stamp tone="vinho">Oculta pela moderação</Stamp>
                  </div>
                ) : null}
                <p className="whitespace-pre-line break-words">{post.body}</p>
                {post.photos.some((photo) => photo.url) ? (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {post.photos.map((photo, index) =>
                      photo.url ? (
                        <li key={photo.id}>
                          <a href={photo.url} target="_blank" rel="noreferrer">
                            <img
                              src={photo.url}
                              alt={`Foto ${index + 1} da mensagem de ${post.authorName}`}
                              loading="lazy"
                              className="max-h-96 w-full rounded-sm border-2 border-sepia object-contain"
                            />
                          </a>
                        </li>
                      ) : null,
                    )}
                  </ul>
                ) : null}
                {mine || (canModerate && !post.isOpening) ? (
                  <div className="flex flex-wrap items-center gap-3">
                    {mine ? (
                      <Link href={`/forum/m/${post.id}/editar`} className="underline underline-offset-4">
                        Editar
                      </Link>
                    ) : null}
                    {!post.isOpening && (mine || canModerate) ? <DeletePostForm id={post.id} /> : null}
                    {canModerate && !post.isOpening ? <HidePostForm postId={post.id} hidden={post.isHidden} /> : null}
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ol>

      {topic.isLocked && !canModerate ? (
        <Notice>Este tópico foi fechado e não aceita novas respostas.</Notice>
      ) : topic.isHidden ? null : (
        <Card>
          {topic.isLocked ? <p className="mb-3">Tópico fechado: só a moderação pode responder.</p> : null}
          <ReplyForm topicId={topic.id} />
        </Card>
      )}

      {isAuthor ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Seu tópico</h2>
          <EditTitleForm topicId={topic.id} title={topic.title} />
        </Card>
      ) : null}

      {canModerate ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Moderação</h2>
          <ModerationForms topicId={topic.id} pinned={topic.isPinned} locked={topic.isLocked} hidden={topic.isHidden} />
        </Card>
      ) : null}

      {canModerate || (isAuthor && !othersReplied) ? (
        <Card>
          <DeleteForm
            action={deleteTopic}
            hidden={{ topicId: topic.id }}
            title="Apagar tópico"
            description={
              canModerate
                ? "Remove o tópico, todas as respostas e as fotos. Para só tirá-lo de circulação, prefira ocultar ou fechar."
                : "Remove o tópico e as fotos. Só é possível enquanto ninguém mais respondeu."
            }
            buttonLabel="Apagar tópico"
          />
        </Card>
      ) : null}
    </div>
  );
}
