import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Card } from "@/components/ui/card";
import { DeleteForm } from "@/components/ui/delete-form";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { cancelPoll } from "@/features/associacao/actions";
import { VoteForm } from "@/features/associacao/components/area-forms";
import { getPollOptions, getPollResults, listPolls } from "@/features/associacao/queries";
import { pollState } from "@/features/associacao/schemas";
import { requireActiveMember } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Associação: votação" };

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);

export default async function PollPage({ params, searchParams }: PageProps<"/associacao/votacoes/[id]">) {
  const member = await requireActiveMember();
  const isManager = member.permissions.includes(PERMISSIONS.associationManage);
  const { id } = await params;
  const { criada } = await searchParams;
  const poll = (await listPolls()).find((item) => item.id === id);
  if (!poll) notFound();
  const state = pollState(poll);
  const [options, results] = await Promise.all([
    getPollOptions(poll.id),
    state === "encerrada" ? getPollResults(poll.id) : Promise.resolve(null),
  ]);
  const totalVotes = results?.reduce((sum, row) => sum + row.votes, 0) ?? 0;
  const maxVotes = Math.max(0, ...(results ?? []).map((row) => row.votes));

  return (
    <div className="flex flex-col gap-6">
      <p>
        <Link href="/associacao/votacoes" className="font-semibold underline">
          ← Votações
        </Link>
      </p>
      <h2 className="text-3xl font-semibold">{poll.title}</h2>
      {criada === "1" ? <Notice tone="success">Votação criada.</Notice> : null}
      <p className="rotulo text-sepia-escuro">
        {formatDateTime(poll.opens_at)} até {formatDateTime(poll.closes_at)} · {poll.voters}{" "}
        {poll.voters === 1 ? "pessoa votou" : "pessoas votaram"}
        {poll.max_choices > 1 ? ` · até ${poll.max_choices} escolhas por pessoa` : ""}
      </p>
      {poll.description ? <p className="max-w-prose whitespace-pre-line">{poll.description}</p> : null}

      {state === "cancelada" ? <Notice tone="error">Esta votação foi cancelada e não tem resultado.</Notice> : null}
      {state === "agendada" ? <Notice>A votação abre em {formatDateTime(poll.opens_at)}.</Notice> : null}

      {state === "aberta" ? (
        poll.i_voted ? (
          <Notice tone="success">Você já votou. O resultado sai em {formatDateTime(poll.closes_at)}.</Notice>
        ) : member.isAssociate ? (
          <Card>
            <VoteForm pollId={poll.id} options={options} maxChoices={poll.max_choices} />
          </Card>
        ) : (
          <Notice>Só associados ativos votam. Você acompanha como gestão.</Notice>
        )
      ) : null}

      {state !== "encerrada" ? (
        <section aria-labelledby="opcoes" className="flex flex-col gap-2">
          <h3 id="opcoes" className="text-xl font-semibold">
            Opções
          </h3>
          <ul className="list-disc pl-6">
            {options.map((option) => (
              <li key={option.id}>{option.label}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {results ? (
        <section aria-labelledby="resultado" className="flex flex-col gap-4">
          <h3 id="resultado" className="text-2xl font-semibold">
            Resultado
          </h3>
          <p>
            Participação: {results[0]?.voters ?? 0} de {results[0]?.associates ?? 0} associados ativos hoje (
            {pct(results[0]?.voters ?? 0, results[0]?.associates ?? 0)}%).
          </p>
          <ul className="flex flex-col gap-3">
            {results.map((row) => (
              <li key={row.option_id} className="flex flex-col gap-1">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {row.label} {row.votes === maxVotes && maxVotes > 0 ? <Stamp tone="verde">Mais votada</Stamp> : null}
                  </span>
                  <span>
                    {row.votes} {row.votes === 1 ? "voto" : "votos"} · {pct(row.votes, totalVotes)}%
                  </span>
                </span>
                <span aria-hidden="true" className="h-3 w-full rounded-sm bg-creme">
                  <span className="block h-3 rounded-sm bg-verde" style={{ width: `${pct(row.votes, totalVotes)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {isManager && (state === "aberta" || state === "agendada") ? (
        <Card>
          <DeleteForm
            action={cancelPoll}
            hidden={{ pollId: poll.id }}
            title="Cancelar votação"
            description="A votação fica registrada como cancelada e sem resultado. Os votos já dados não são revelados."
            buttonLabel="Cancelar votação"
          />
        </Card>
      ) : null}
    </div>
  );
}
