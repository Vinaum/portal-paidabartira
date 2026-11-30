import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { Stamp } from "@/components/ui/seal";
import {
  AssociationPix,
  CashflowTable,
  ExpensesTable,
  SummaryCards,
} from "@/features/associacao/components/association-views";
import { InformDueForm } from "@/features/associacao/components/association-forms";
import {
  getCashflow,
  getExpenses,
  getSettings,
  getSummary,
  listMyDues,
} from "@/features/associacao/queries";
import { DUE_LABELS } from "@/features/associacao/schemas";
import { centsToInput, formatBRL } from "@/features/caixinha/money";
import { requireActiveMember } from "@/lib/auth/session";
import { formatMonthTitle, todayInBrasilia } from "@/lib/format";

export const metadata: Metadata = { title: "Associação" };

export default async function AssociationPage() {
  const member = await requireActiveMember();
  const isAssociate = member.isAssociate;

  const today = todayInBrasilia();
  const currentMonth = today.slice(0, 7);
  const [summary, cashflow, expenses, settings, dues] = await Promise.all([
    getSummary(),
    getCashflow(),
    getExpenses(),
    getSettings(),
    isAssociate ? listMyDues(member.id) : Promise.resolve([]),
  ]);

  return (
    <div className="flex flex-col gap-8">
      {summary ? (
        <SummaryCards raised={summary.raised_cents} spent={summary.spent_cents} balance={summary.balance_cents} associates={summary.associates} />
      ) : null}

      {isAssociate && settings ? (
        <section aria-labelledby="mensalidade" className="flex flex-col gap-4">
          <h2 id="mensalidade" className="text-2xl font-semibold">Mensalidade</h2>
          <Card className="flex flex-col gap-6">
            <AssociationPix settings={settings} />
            <div className="border-t border-sepia pt-4">
              <h3 className="mb-3 text-xl font-semibold">Avisar que paguei</h3>
              <InformDueForm currentMonth={currentMonth} suggested={settings.monthly_cents ? centsToInput(settings.monthly_cents) : ""} />
            </div>
          </Card>
          {dues.length > 0 ? (
            <ul className="flex flex-col divide-y divide-sepia">
              {dues.map((due) => (
                <li key={due.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  {formatMonthTitle(due.ref_month)}
                  <span className="flex items-center gap-3">
                    {formatBRL(due.amount_cents)}
                    <Stamp tone={due.status === "confirmed" ? "verde" : due.status === "rejected" ? "vinho" : "preto"}>{DUE_LABELS[due.status]}</Stamp>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="contas" className="flex flex-col gap-4">
        <h2 id="contas" className="text-2xl font-semibold">Prestação de contas</h2>
        <p className="max-w-prose text-sm text-sepia-escuro">
          Entradas aparecem somadas por mês; quem contribuiu não é identificado. As saídas aparecem uma a uma. Os períodos
          com contas aprovadas ficam em Compliance.
        </p>
        <CashflowTable rows={cashflow} />
        <h3 className="text-xl font-semibold">Saídas</h3>
        <ExpensesTable rows={expenses} />
      </section>
    </div>
  );
}
