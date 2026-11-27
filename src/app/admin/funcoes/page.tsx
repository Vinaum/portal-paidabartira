import type { Metadata } from "next";

import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stamp } from "@/components/ui/seal";
import { SectionHeading } from "@/components/ui/section-heading";
import { listMemberOptions } from "@/features/caixinha/queries";
import { AssignRoleForm, EndRoleForm } from "@/features/funcoes/components/role-forms";
import { listAssignments, listOrgRoles, listOrganizations, type Assignment } from "@/features/funcoes/queries";
import { assignmentStatus } from "@/features/funcoes/schemas";
import { requirePermission } from "@/lib/auth/session";
import { formatDay, todayInBrasilia } from "@/lib/format";
import { PERMISSIONS, PERMISSION_LABELS, isPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Funções nas organizações" };

function period(row: Assignment): string {
  return row.endsOn ? `${formatDay(row.startsOn)} a ${formatDay(row.endsOn)}` : `desde ${formatDay(row.startsOn)}`;
}

export default async function RolesPage({ searchParams }: PageProps<"/admin/funcoes">) {
  await requirePermission(PERMISSIONS.rolesAssign);
  const { pessoa } = await searchParams;
  const search = typeof pessoa === "string" ? pessoa.trim().slice(0, 60) : "";
  const today = todayInBrasilia();
  const [organizations, roles, assignments, members] = await Promise.all([
    listOrganizations(),
    listOrgRoles(),
    listAssignments(),
    listMemberOptions(search || undefined),
  ]);
  const roleLabel = new Map(roles.map((role) => [role.key, role.label]));

  return (
    <div className="flex flex-col gap-6">
      <SectionHeading as="h1" kicker="Administração" title="Funções nas organizações" />
      <p className="max-w-prose">
        Cada função vale só na organização em que foi atribuída: quem é tesoureiro da Associação não vê o financeiro da
        República. Administradores e superadmin continuam com acesso a tudo.
      </p>

      {organizations.map((org) => {
        const rows = assignments.filter((row) => row.organizationId === org.id);
        const current = rows.filter((row) => assignmentStatus(row, today) !== "encerrada");
        const past = rows.filter((row) => assignmentStatus(row, today) === "encerrada");
        return (
          <section key={org.id} aria-labelledby={`org-${org.id}`} className="flex flex-col gap-3">
            <h2 id={`org-${org.id}`} className="text-2xl font-semibold">
              {org.name}
            </h2>
            {current.length === 0 ? (
              <Notice>Nenhuma função atribuída.</Notice>
            ) : (
              <ul className="flex flex-col divide-y divide-sepia rounded-sm border border-sepia bg-papel">
                {current.map((row) => {
                  const label = `${roleLabel.get(row.roleKey) ?? row.roleKey} de ${row.memberName}`;
                  return (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <span className="flex flex-wrap items-center gap-2">
                        <strong>{roleLabel.get(row.roleKey) ?? row.roleKey}</strong>
                        <span>{row.memberName}</span>
                        <span className="rotulo text-sepia-escuro">{period(row)}</span>
                        {assignmentStatus(row, today) === "futura" ? <Stamp tone="preto">Começa depois</Stamp> : null}
                        {row.fromMandate ? <Stamp tone="verde">Mandato</Stamp> : null}
                      </span>
                      {row.fromMandate ? (
                        <span className="text-sm text-sepia-escuro">Encerra com o mandato</span>
                      ) : (
                        <EndRoleForm assignmentId={row.id} label={label} />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {past.length > 0 ? (
              <details>
                <summary className="cursor-pointer font-semibold">Histórico ({past.length})</summary>
                <ul className="mt-2 flex flex-col gap-1">
                  {past.map((row) => (
                    <li key={row.id}>
                      {roleLabel.get(row.roleKey) ?? row.roleKey} · {row.memberName} ·{" "}
                      <span className="rotulo text-sepia-escuro">{period(row)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        );
      })}

      <Card className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Atribuir função</h2>
        <form action="/admin/funcoes" method="get" role="search" className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="pessoa" className="font-semibold">
              Filtrar pessoas pelo nome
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
        <AssignRoleForm
          organizations={organizations.map((org) => ({ id: org.id, name: org.name }))}
          roles={roles.map((role) => ({ key: role.key, label: role.label }))}
          members={members}
          today={today}
        />
      </Card>

      <section aria-labelledby="o-que-cada-uma" className="flex flex-col gap-3">
        <h2 id="o-que-cada-uma" className="text-2xl font-semibold">
          O que cada função permite
        </h2>
        <dl className="flex flex-col gap-3">
          {roles.map((role) => (
            <div key={role.key}>
              <dt className="font-semibold">{role.label}</dt>
              <dd>
                {role.description}{" "}
                <span className="text-sm text-sepia-escuro">
                  ({role.permissions.map((perm) => (isPermission(perm) ? PERMISSION_LABELS[perm] : perm)).join("; ")})
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
