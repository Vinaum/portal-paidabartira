import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { SectionHeading } from "@/components/ui/section-heading";
import { GroupForm } from "@/features/grupos/components/group-forms";
import { listGroups, type GroupSummary } from "@/features/grupos/queries";
import { requireActiveMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Grupos" };

function GroupList({ groups }: { groups: GroupSummary[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {groups.map((group) => (
        <li key={group.id}>
          <Card className="flex h-full flex-col gap-1">
            <h3 className="text-xl font-semibold">
              <Link href={`/grupos/${group.id}`} className="underline-offset-4 hover:underline">
                {group.name}
              </Link>
            </h3>
            {group.description ? <p>{group.description}</p> : null}
            <p className="flex flex-wrap items-center gap-2">
              <span className="rotulo text-sepia-escuro">
                {group.memberCount} {group.memberCount === 1 ? "pessoa" : "pessoas"}
              </span>
              {group.isManager ? <Stamp tone="verde">Responsável</Stamp> : null}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export default async function GroupsPage({ searchParams }: PageProps<"/grupos">) {
  const member = await requireActiveMember();
  const params = await searchParams;
  const groups = await listGroups(member.id);
  const mine = groups.filter((group) => group.isMember);
  // A administração vê nome e participantes dos demais grupos, nunca o conteúdo.
  const others = groups.filter((group) => !group.isMember);

  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Área de integrantes" title="Grupos" />
      <p className="max-w-prose">
        Grupos fechados: só quem participa sabe que o grupo existe e vê o fórum e as caixinhas dele.
      </p>
      {params.excluido === "1" ? <Notice tone="success">Grupo excluído.</Notice> : null}
      {params.saiu === "1" ? <Notice tone="success">Você saiu do grupo.</Notice> : null}

      <section aria-labelledby="meus-grupos" className="flex flex-col gap-3">
        <h2 id="meus-grupos" className="text-2xl font-semibold">
          Meus grupos
        </h2>
        {mine.length === 0 ? <Notice>Você ainda não participa de nenhum grupo.</Notice> : <GroupList groups={mine} />}
      </section>

      <Card className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Criar grupo</h2>
        <p>Você vira responsável e pode adicionar pessoas, criar a caixinha do grupo e moderar o fórum dele.</p>
        <GroupForm />
      </Card>

      {others.length > 0 ? (
        <section aria-labelledby="todos-grupos" className="flex flex-col gap-3">
          <h2 id="todos-grupos" className="text-2xl font-semibold">
            Outros grupos (visão da administração)
          </h2>
          <p className="text-sm text-sepia-escuro">
            Você vê o nome e quem participa, para ajudar a resolver problemas. Fórum e caixinhas desses grupos ficam
            fechados.
          </p>
          <GroupList groups={others} />
        </section>
      ) : null}
    </div>
  );
}
