import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { ObligationActions, ObligationForm, PeriodForm } from "@/features/associacao/components/area-forms";
import { DocumentsList } from "@/features/associacao/components/association-views";
import { listAccountPeriods, listDocuments, listObligations } from "@/features/associacao/queries";
import { DOC_KIND_LABELS } from "@/features/associacao/schemas";
import { formatBRL } from "@/features/caixinha/money";
import { requireActiveMember } from "@/lib/auth/session";
import { formatDate, formatDay, todayInBrasilia } from "@/lib/format";
import { PERMISSIONS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Associação: compliance" };

export default async function AssociationCompliancePage() {
  const member = await requireActiveMember();
  const isManager = member.permissions.includes(PERMISSIONS.associationManage);
  const [periods, obligations, documents] = await Promise.all([listAccountPeriods(), listObligations(), listDocuments()]);
  const today = todayInBrasilia();
  const docTitle = new Map(documents.map((doc) => [doc.id, doc]));
  const pending = obligations.filter((item) => !item.done_on);
  const done = obligations.filter((item) => item.done_on).reverse();
  const complianceDocs = documents.filter((doc) => doc.kind === "compliance");

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="contas-aprovadas" className="flex flex-col gap-4">
        <h2 id="contas-aprovadas" className="text-2xl font-semibold">
          Contas aprovadas por período
        </h2>
        <p className="max-w-prose text-sm text-sepia-escuro">
          Os valores ficam registrados como estavam no livro-caixa no dia da aprovação.
        </p>
        {periods.length === 0 ? (
          <Notice>Nenhum período aprovado ainda.</Notice>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Contas aprovadas por período</caption>
              <thead>
                <tr className="border-b-2 border-preto">
                  <th scope="col" className="py-2 pr-3">Período</th>
                  <th scope="col" className="py-2 pr-3 text-right">Entradas</th>
                  <th scope="col" className="py-2 pr-3 text-right">Saídas</th>
                  <th scope="col" className="py-2 pr-3 text-right">Saldo ao fim</th>
                  <th scope="col" className="py-2">Aprovação</th>
                </tr>
              </thead>
              <tbody>
                {periods.map((period) => {
                  const doc = period.document_id ? docTitle.get(period.document_id) : null;
                  return (
                    <tr key={period.id} className="border-b border-sepia align-top">
                      <th scope="row" className="py-2 pr-3 font-semibold">
                        {period.label}
                        <span className="block text-sm font-normal text-sepia-escuro">
                          {formatDay(period.period_start)} a {formatDay(period.period_end)}
                        </span>
                      </th>
                      <td className="py-2 pr-3 text-right">{formatBRL(period.income_cents)}</td>
                      <td className="py-2 pr-3 text-right">{formatBRL(period.expense_cents)}</td>
                      <td className="py-2 pr-3 text-right font-semibold">{formatBRL(period.balance_end_cents)}</td>
                      <td className="py-2">
                        <Stamp tone="verde">Aprovado</Stamp>
                        <span className="block text-sm">{formatDate(period.approved_at)}</span>
                        {doc?.url ? (
                          <a href={doc.url} target="_blank" rel="noreferrer" className="block text-sm underline">
                            {doc.title}
                          </a>
                        ) : null}
                        {period.notes ? <span className="block text-sm">{period.notes}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {isManager ? (
          <Card className="flex flex-col gap-4">
            <h3 className="text-xl font-semibold">Aprovar contas de um período</h3>
            <PeriodForm
              documents={documents
                .filter((doc) => doc.kind === "ata" || doc.kind === "prestacao_contas" || doc.kind === "compliance")
                .map((doc) => ({ id: doc.id, name: `${DOC_KIND_LABELS[doc.kind]}: ${doc.title}` }))}
            />
          </Card>
        ) : null}
      </section>

      <section aria-labelledby="obrigacoes" className="flex flex-col gap-4">
        <h2 id="obrigacoes" className="text-2xl font-semibold">
          Calendário de obrigações
        </h2>
        {pending.length === 0 ? <Notice>Nenhuma obrigação pendente.</Notice> : null}
        <ul className="flex flex-col divide-y divide-sepia rounded-2xl border border-sepia bg-papel">
          {pending.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <span>
                <strong>{item.title}</strong>
                <span className="rotulo ml-2 text-sepia-escuro">prazo {formatDay(item.due_on)}</span>
                {item.due_on < today ? <span className="ml-2"><Stamp tone="vinho">Atrasada</Stamp></span> : null}
                {item.description ? <span className="block text-sm">{item.description}</span> : null}
              </span>
              {isManager ? <ObligationActions obligationId={item.id} done={false} title={item.title} /> : null}
            </li>
          ))}
        </ul>
        {done.length > 0 ? (
          <details>
            <summary className="cursor-pointer font-semibold">Cumpridas ({done.length})</summary>
            <ul className="mt-2 flex flex-col gap-2">
              {done.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    {item.title} · <span className="rotulo text-sepia-escuro">cumprida em {formatDay(item.done_on ?? item.due_on)}</span>
                  </span>
                  {isManager ? <ObligationActions obligationId={item.id} done title={item.title} /> : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {isManager ? (
          <Card className="flex flex-col gap-4">
            <h3 className="text-xl font-semibold">Nova obrigação</h3>
            <ObligationForm />
          </Card>
        ) : null}
      </section>

      <section aria-labelledby="docs-compliance" className="flex flex-col gap-4">
        <h2 id="docs-compliance" className="text-2xl font-semibold">
          Documentos de compliance
        </h2>
        {complianceDocs.length === 0 ? (
          <Notice>Nenhum documento de compliance (certidões, políticas, relatórios do conselho fiscal) publicado.</Notice>
        ) : (
          <DocumentsList documents={complianceDocs} />
        )}
      </section>
    </div>
  );
}
