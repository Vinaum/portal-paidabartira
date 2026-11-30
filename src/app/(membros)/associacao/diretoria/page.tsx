import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { BoardForm } from "@/features/associacao/components/area-forms";
import { listActiveAssociates, listBoardTerms, listPolls } from "@/features/associacao/queries";
import { listOrgRoles } from "@/features/funcoes/queries";
import { requireActiveMember } from "@/lib/auth/session";
import { formatDay, todayInBrasilia } from "@/lib/format";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Associação: diretoria" };

export default async function BoardPage() {
  const member = await requireActiveMember();
  const isManager = member.permissions.includes(PERMISSIONS.associationManage);
  const today = todayInBrasilia();
  const [terms, polls, associates, roles] = await Promise.all([
    listBoardTerms(),
    isManager ? listPolls() : Promise.resolve([]),
    isManager ? listActiveAssociates() : Promise.resolve([]),
    isManager ? listOrgRoles() : Promise.resolve([]),
  ]);
  const current = terms.find((term) => term.startsOn <= today && (!term.endsOn || term.endsOn >= today));
  const others = terms.filter((term) => term !== current);
  const period = (term: (typeof terms)[number]) =>
    term.endsOn ? `${formatDay(term.startsOn)} a ${formatDay(term.endsOn)}` : `desde ${formatDay(term.startsOn)}`;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="atual" className="flex flex-col gap-4">
        <h2 id="atual" className="text-2xl font-semibold">
          Diretoria atual
        </h2>
        {current ? (
          <Card className="flex flex-col gap-3">
            <p className="flex flex-wrap items-center gap-2">
              <strong className="text-xl">{current.label}</strong>
              <Stamp tone="verde">Em exercício</Stamp>
              <span className="rotulo text-sepia-escuro">{period(current)}</span>
            </p>
            <dl className="grid gap-2 sm:grid-cols-2">
              {current.seats.map((seat) => (
                <div key={`${seat.office}-${seat.memberId}`} className="rounded-sm border border-sepia bg-creme p-3">
                  <dt className="rotulo text-sepia-escuro">{seat.office}</dt>
                  <dd className="font-semibold">
                    {seat.memberId ? (
                      <Link href={`/diretorio/${seat.memberId}`} className="underline-offset-4 hover:underline">
                        {seat.name}
                      </Link>
                    ) : (
                      seat.name
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {current.pollId ? (
              <p>
                <Link href={`/associacao/votacoes/${current.pollId}`} className="underline">
                  Ver a votação que elegeu esta diretoria
                </Link>
              </p>
            ) : null}
          </Card>
        ) : (
          <Notice>Nenhuma diretoria em exercício registrada.</Notice>
        )}
      </section>

      {others.length > 0 ? (
        <section aria-labelledby="outras" className="flex flex-col gap-3">
          <h2 id="outras" className="text-2xl font-semibold">
            Outras gestões
          </h2>
          <ul className="flex flex-col gap-3">
            {others.map((term) => (
              <li key={term.id} className="rounded-2xl border border-sepia bg-papel p-3">
                <p className="flex flex-wrap items-center gap-2">
                  <strong>{term.label}</strong>
                  <span className="rotulo text-sepia-escuro">{period(term)}</span>
                  {term.startsOn > today ? <Stamp tone="preto">Próxima</Stamp> : null}
                </p>
                <p className="text-sm">{term.seats.map((seat) => `${seat.office}: ${seat.name}`).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {isManager ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Registrar diretoria eleita</h2>
          <BoardForm
            members={associates.map((associate) => ({ id: associate.member_id, name: associate.display_name }))}
            polls={polls.map((poll) => ({ id: poll.id, name: poll.title }))}
            roles={roles.map((role) => ({ key: role.key, label: role.label }))}
          />
        </Card>
      ) : null}
    </div>
  );
}
