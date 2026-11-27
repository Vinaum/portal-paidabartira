/* eslint-disable @next/next/no-img-element -- endereço assinado e temporário. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { AddPhotosForm, EditPostForm, RemovePhotoForm } from "@/features/forum/components/forum-forms";
import { getPost } from "@/features/forum/queries";
import { MAX_PHOTOS } from "@/features/forum/schemas";
import { requireActiveMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Editar mensagem" };

export default async function EditPostPage({ params }: PageProps<"/forum/m/[id]/editar">) {
  const member = await requireActiveMember();
  const { id } = await params;
  const post = await getPost(id);
  if (!post || post.authorId !== member.id) notFound();
  const free = MAX_PHOTOS - post.photos.length;
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Fórum" title="Editar mensagem" />
      <p>
        <Link href={`/forum/t/${post.topicId}#m-${post.id}`} className="underline underline-offset-4">
          Voltar ao tópico
        </Link>
      </p>
      <Card>
        <EditPostForm postId={post.id} body={post.body} />
      </Card>
      <Card className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Fotos</h2>
        {post.photos.length === 0 ? <p>Nenhuma foto anexada.</p> : null}
        <ul className="grid gap-4 sm:grid-cols-2">
          {post.photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col gap-2">
              {photo.url ? (
                <img src={photo.url} alt={`Foto ${index + 1}`} className="max-h-64 w-full rounded-sm border-2 border-sepia object-contain" />
              ) : null}
              <RemovePhotoForm postId={post.id} photoId={photo.id} />
            </li>
          ))}
        </ul>
        {free > 0 ? <AddPhotosForm postId={post.id} free={free} /> : <p>Limite de {MAX_PHOTOS} fotos atingido.</p>}
      </Card>
    </div>
  );
}
