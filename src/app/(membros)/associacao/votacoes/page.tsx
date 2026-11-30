import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { PollForm } from "@/features/associacao/components/area-forms";
import { listPolls } from "@/features/associacao/queries";
import { POLL_STATE_LABELS as STATE_LABELS, pollState } from "@/features/associacao/schemas";
import { toLocalInput } from "@/features/eventos/time";
import { requireActiveMember } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Associação: votações" };

export default async function PollsPage() {
  const member = await requireActiveMember();
  const isManager = member.permissions.includes(PERMISSIONS.associationManage);
  const polls = await listPolls();
  const now = new Date();
  const withState = polls.map((poll) => ({ ...poll, state: pollState(poll, now) }));
  const open = withState.filter((poll) => poll.state === "aberta" || poll.state === "agendada");
  const past = withState.filter((poll) => poll.state === "encerrada" || poll.state === "cancelada");
  const opens = toLocalInput(new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000).toISOString());
  const closes = toLocalInput(new Date(now.getTime() + 7 * 86_400_000).toISOString()).slice(0, 11) + "20:00";

  const list = (items: typeof withState) => (
    <ul className="flex flex-col gap-3">
      {items.map((poll) => (
        <li key={poll.id}>
          <Link href={`/associacao/votacoes/${poll.id}`} className="flex flex-col gap-1 rounded-2xl border border-sepia bg-papel p-4 hover:border-campo">
            <span className="flex flex-wrap items-center gap-2">
              <Stamp tone={poll.state === "aberta" ? "verde" : poll.state === "cancelada" ? "vinho" : "preto"}>
                {STATE_LABELS[poll.state]}
              </Stamp>
              {poll.i_voted ? <Stamp tone="verde">Você votou</Stamp> : null}
              <span className="text-xl font-semibold">{poll.title}</span>
            </span>
            <span className="rotulo text-sepia-escuro">
              {poll.state === "agendada" ? `abre em ${formatDateTime(poll.opens_at)}` : `até ${formatDateTime(poll.closes_at)}`} ·{" "}
              {poll.voters} {poll.voters === 1 ? "voto" : "votos"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-prose">
        Voto secreto: o portal registra quem votou, nunca em quê. O resultado aparece quando a votação termina.
      </p>
      <section aria-labelledby="em-andamento" className="flex flex-col gap-3">
        <h2 id="em-andamento" className="text-2xl font-semibold">
          Abertas e agendadas
        </h2>
        {open.length === 0 ? <Notice>Nenhuma votação aberta.</Notice> : list(open)}
      </section>
      {past.length > 0 ? (
        <section aria-labelledby="encerradas" className="flex flex-col gap-3">
          <h2 id="encerradas" className="text-2xl font-semibold">
            Encerradas
          </h2>
          {list(past)}
        </section>
      ) : null}
      {isManager ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Nova votação</h2>
          <PollForm defaultOpens={opens} defaultCloses={closes} />
        </Card>
      ) : null}
    </div>
  );
}
