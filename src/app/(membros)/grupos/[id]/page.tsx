import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteForm } from "@/components/ui/delete-form";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { SectionHeading } from "@/components/ui/section-heading";
import { listFundOverviews, listMemberOptions } from "@/features/caixinha/queries";
import { deleteGroup } from "@/features/grupos/actions";
import {
  AddGroupMemberForm,
  GroupForm,
  GroupFundForm,
  LeaveGroupForm,
  ParticipantActions,
} from "@/features/grupos/components/group-forms";
import { getGroup, getGroupForumSlug } from "@/features/grupos/queries";
import { requireActiveMember } from "@/lib/auth/session";
import { formatBRL } from "@/features/caixinha/money";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Grupo" };

export default async function GroupPage({ params, searchParams }: PageProps<"/grupos/[id]">) {
  const member = await requireActiveMember();
  const { id } = await params;
  const { criado, pessoa } = await searchParams;
  const group = await getGroup(id, member.id);
  if (!group) notFound();

  const isAdminView = !group.isMember && member.permissions.includes(PERMISSIONS.membersManage);
  const canManagePeople = group.isManager || isAdminView;
  const search = typeof pessoa === "string" ? pessoa.trim().slice(0, 60) : "";
  const [forumSlug, funds, options] = await Promise.all([
    group.isMember ? getGroupForumSlug(group.id) : Promise.resolve(null),
    group.isMember ? listFundOverviews() : Promise.resolve([]),
    canManagePeople ? listMemberOptions(search || undefined) : Promise.resolve([]),
  ]);
  const groupFunds = funds.filter((fund) => fund.group_id === group.id);
  const participantIds = new Set(group.participants.map((item) => item.memberId));

  return (
    <div className="flex flex-col gap-6">
      <p>
        <Link href="/grupos" className="font-semibold underline">
          ← Grupos
        </Link>
      </p>
      <SectionHeading as="h1" kicker="Grupo fechado" title={group.name} />
      {group.description ? <p className="max-w-prose">{group.description}</p> : null}
      {criado === "1" ? (
        <Notice tone="success">Grupo criado. Adicione as pessoas: só elas vão ver o grupo, o fórum e as caixinhas.</Notice>
      ) : null}
      {isAdminView ? (
        <Notice>
          Você não participa deste grupo. Como administração, vê o nome e quem participa e pode ajustar participantes e
          responsáveis. O fórum e as caixinhas do grupo ficam fechados.
        </Notice>
      ) : null}

      {group.isMember ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold">Fórum do grupo</h2>
            <p>Conversas que só o grupo vê.</p>
            {forumSlug ? (
              <Link href={`/forum/c/${forumSlug}`} className={buttonClass("primary", "self-start")}>
                Abrir o fórum
              </Link>
            ) : null}
          </Card>
          <Card className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold">Caixinhas do grupo</h2>
            {groupFunds.length === 0 ? (
              <p>Nenhuma caixinha ainda.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {groupFunds.map((fund) => (
                  <li key={fund.id}>
                    <Link href={`/financeiro/${fund.id}`} className="font-semibold underline">
                      {fund.name}
                    </Link>
                    {fund.balance_cents !== null ? (
                      <span className="rotulo ml-2 text-sepia-escuro">saldo {formatBRL(fund.balance_cents)}</span>
                    ) : null}
                    {!fund.is_active ? <span className="ml-2 text-sm">(encerrada)</span> : null}
                  </li>
                ))}
              </ul>
            )}
            {group.isManager ? <GroupFundForm groupId={group.id} /> : null}
          </Card>
        </div>
      ) : null}

      <section aria-labelledby="participantes" className="flex flex-col gap-3">
        <h2 id="participantes" className="text-2xl font-semibold">
          Participantes ({group.participants.length})
        </h2>
        <ul className="flex flex-col divide-y divide-sepia rounded-sm border border-sepia bg-papel">
          {group.participants.map((participant) => (
            <li key={participant.memberId} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <span className="flex flex-wrap items-center gap-2">
                <Link href={`/diretorio/${participant.memberId}`} className="font-semibold underline-offset-4 hover:underline">
                  {participant.name}
                </Link>
                {participant.isManager ? <Stamp tone="verde">Responsável</Stamp> : null}
                {participant.memberId === member.id ? <span className="rotulo text-sepia-escuro">você</span> : null}
              </span>
              {canManagePeople && participant.memberId !== member.id ? (
                <ParticipantActions
                  groupId={group.id}
                  memberId={participant.memberId}
                  name={participant.name}
                  isManager={participant.isManager}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {canManagePeople ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Adicionar pessoa</h2>
          <form method="get" role="search" className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="pessoa" className="font-semibold">
                Filtrar pelo nome
              </label>
              <input
                id="pessoa"
                name="pessoa"
                type="search"
                defaultValue={search}
                maxLength={60}
                className="block min-h-11 w-64 rounded-sm border-2 border-sepia bg-creme px-3 py-2 text-preto focus:border-verde"
              />
            </div>
            <button type="submit" className={buttonClass("outline")}>
              Filtrar
            </button>
          </form>
          <AddGroupMemberForm
            groupId={group.id}
            options={options.filter((option) => !participantIds.has(option.id))}
          />
        </Card>
      ) : null}

      {group.isManager ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Editar grupo</h2>
          <GroupForm group={{ id: group.id, name: group.name, description: group.description ?? "" }} />
        </Card>
      ) : null}

      {group.isMember ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">Sair do grupo</h2>
          <p>
            Você deixa de ver o grupo, o fórum e as caixinhas dele.
            {group.isManager ? " Se for a única pessoa responsável, torne outra pessoa responsável antes." : ""}
          </p>
          <LeaveGroupForm groupId={group.id} memberId={member.id} />
        </Card>
      ) : null}

      {group.isManager ? (
        <Card>
          <DeleteForm
            action={deleteGroup}
            hidden={{ groupId: group.id }}
            title="Excluir grupo"
            description="Apaga o grupo, a lista de participantes e todo o fórum do grupo (tópicos, respostas e fotos). Caixinhas do grupo precisam ser excluídas antes."
            buttonLabel="Excluir grupo"
          />
        </Card>
      ) : null}
    </div>
  );
}
