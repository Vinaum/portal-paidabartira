"use client";

import { useActionState, useEffect, useRef } from "react";

import { SelectField } from "@/components/ui/form-fields";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { initialFormState } from "@/lib/form";

import { assignRole, endRole } from "../actions";

type Option = { id: string; name: string };

export function AssignRoleForm({
  organizations,
  roles,
  members,
  today,
}: {
  organizations: Option[];
  roles: { key: string; label: string }[];
  members: Option[];
  today: string;
}) {
  const [state, formAction] = useActionState(assignRole, initialFormState);
  const errors = state.fieldErrors ?? {};
  const v = (key: string, fallback = "") => state.values?.[key] ?? fallback;
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      {state.message ? <Notice tone={state.status === "error" ? "error" : "success"}>{state.message}</Notice> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField name="organizationId" label="Organização" required defaultValue={v("organizationId")} error={errors.organizationId}>
          <option value="">Escolha…</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </SelectField>
        <SelectField name="roleKey" label="Função" required defaultValue={v("roleKey")} error={errors.roleKey}>
          <option value="">Escolha…</option>
          {roles.map((role) => (
            <option key={role.key} value={role.key}>
              {role.label}
            </option>
          ))}
        </SelectField>
        <SelectField name="memberId" label="Pessoa" required defaultValue={v("memberId")} error={errors.memberId}>
          <option value="">Escolha…</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="startsOn" label="Início" type="date" required defaultValue={v("startsOn", today)} error={errors.startsOn} />
        <TextField
          name="endsOn"
          label="Fim (opcional)"
          type="date"
          defaultValue={v("endsOn")}
          hint="Em branco: até ser encerrada."
          error={errors.endsOn}
        />
      </div>
      <p className="text-sm text-sepia-escuro">
        Ninguém atribui função a si mesmo. Funções ligadas a um mandato nascem e terminam com ele.
      </p>
      <div>
        <SubmitButton pendingLabel="Atribuindo…">Atribuir função</SubmitButton>
      </div>
    </form>
  );
}

export function EndRoleForm({ assignmentId, label }: { assignmentId: string; label: string }) {
  const [state, formAction] = useActionState(endRole, initialFormState);
  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <SubmitButton variant="outline" pendingLabel="Encerrando…" ariaLabel={`Encerrar ${label}`}>
        Encerrar
      </SubmitButton>
      {state.status === "error" ? <span className="text-sm font-semibold text-vinho">{state.message}</span> : null}
    </form>
  );
}
