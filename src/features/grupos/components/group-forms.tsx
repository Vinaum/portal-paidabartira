"use client";

import { useActionState } from "react";

import { CheckboxField, SelectField, TextareaField } from "@/components/ui/form-fields";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { initialFormState, type FormState } from "@/lib/form";

import { addGroupMember, createGroupFund, removeGroupMember, saveGroup, setGroupManager } from "../actions";

function Feedback({ state }: { state: FormState }) {
  if (!state.message) return null;
  return <Notice tone={state.status === "error" ? "error" : "success"}>{state.message}</Notice>;
}

export function GroupForm({ group }: { group?: { id: string; name: string; description: string } }) {
  const [state, formAction] = useActionState(saveGroup, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <input type="hidden" name="groupId" value={group?.id ?? ""} />
      <TextField
        name="name"
        label="Nome do grupo"
        required
        maxLength={60}
        defaultValue={state.values?.name ?? group?.name}
        error={errors.name}
      />
      <TextareaField
        name="description"
        label="Descrição (opcional)"
        rows={2}
        maxLength={300}
        defaultValue={state.values?.description ?? group?.description}
        error={errors.description}
      />
      <div>
        <SubmitButton variant={group ? "outline" : "primary"} pendingLabel="Salvando…">
          {group ? "Salvar grupo" : "Criar grupo"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function AddGroupMemberForm({ groupId, options }: { groupId: string; options: { id: string; name: string }[] }) {
  const [state, formAction] = useActionState(addGroupMember, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Feedback state={state} />
      <input type="hidden" name="groupId" value={groupId} />
      <SelectField name="memberId" label="Pessoa" required defaultValue="" error={state.fieldErrors?.memberId}>
        <option value="" disabled>
          Escolha…
        </option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </SelectField>
      <CheckboxField name="asManager">Também como responsável</CheckboxField>
      <div>
        <SubmitButton pendingLabel="Adicionando…">Adicionar ao grupo</SubmitButton>
      </div>
    </form>
  );
}

export function ParticipantActions({
  groupId,
  memberId,
  name,
  isManager,
}: {
  groupId: string;
  memberId: string;
  name: string;
  isManager: boolean;
}) {
  const [managerState, managerAction] = useActionState(setGroupManager, initialFormState);
  const [removeState, removeAction] = useActionState(removeGroupMember, initialFormState);
  const error = [managerState, removeState].find((state) => state.status === "error")?.message;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <form action={managerAction}>
        <input type="hidden" name="groupId" value={groupId} />
        <input type="hidden" name="memberId" value={memberId} />
        <input type="hidden" name="manager" value={isManager ? "0" : "1"} />
        <SubmitButton variant="outline" pendingLabel="Salvando…" ariaLabel={isManager ? `Tirar ${name} da responsabilidade` : `Tornar ${name} responsável`}>
          {isManager ? "Tirar responsável" : "Tornar responsável"}
        </SubmitButton>
      </form>
      <form action={removeAction}>
        <input type="hidden" name="groupId" value={groupId} />
        <input type="hidden" name="memberId" value={memberId} />
        <SubmitButton variant="outline" pendingLabel="Removendo…" ariaLabel={`Remover ${name} do grupo`}>
          Remover
        </SubmitButton>
      </form>
      {error ? (
        <span role="alert" className="text-sm font-semibold text-vinho">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function LeaveGroupForm({ groupId, memberId }: { groupId: string; memberId: string }) {
  const [state, formAction] = useActionState(removeGroupMember, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Feedback state={state} />
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="memberId" value={memberId} />
      <div>
        <SubmitButton variant="outline" pendingLabel="Saindo…">
          Sair do grupo
        </SubmitButton>
      </div>
    </form>
  );
}

export function GroupFundForm({ groupId }: { groupId: string }) {
  const [state, formAction] = useActionState(createGroupFund, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Feedback state={state} />
      <input type="hidden" name="groupId" value={groupId} />
      <TextField
        name="fundName"
        label="Nome da caixinha"
        required
        maxLength={80}
        defaultValue={state.values?.fundName}
        error={errors.name}
      />
      <TextareaField
        name="fundDescription"
        label="Para que serve (opcional)"
        rows={2}
        defaultValue={state.values?.fundDescription}
        error={errors.description}
      />
      <div>
        <SubmitButton variant="outline" pendingLabel="Criando…">
          Criar caixinha do grupo
        </SubmitButton>
      </div>
    </form>
  );
}
