"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { SelectField, TextareaField } from "@/components/ui/form-fields";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { initialFormState, type FormState } from "@/lib/form";

import {
  addAssociate,
  addObligation,
  approvePeriod,
  castVote,
  createPoll,
  registerBoard,
  removeObligation,
  toggleObligation,
} from "../actions";

type Option = { id: string; name: string };

function Feedback({ state }: { state: FormState }) {
  return state.message ? <Notice tone={state.status === "error" ? "error" : "success"}>{state.message}</Notice> : null;
}

export function AddAssociateForm({ options }: { options: Option[] }) {
  const [state, formAction] = useActionState(addAssociate, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Feedback state={state} />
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
      <p className="text-sm text-sepia-escuro">Ex-moradores e agregados. A pessoa passa a ver a área da Associação na hora.</p>
      <div>
        <SubmitButton pendingLabel="Adicionando…">Adicionar associado</SubmitButton>
      </div>
    </form>
  );
}

export function PollForm({ defaultOpens, defaultCloses }: { defaultOpens: string; defaultCloses: string }) {
  const [state, formAction] = useActionState(createPoll, initialFormState);
  const errors = state.fieldErrors ?? {};
  const v = (key: string, fallback = "") => state.values?.[key] ?? fallback;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <TextField name="title" label="Título" required maxLength={140} defaultValue={v("title")} error={errors.title} />
      <TextareaField name="description" label="Explicação (opcional)" rows={3} defaultValue={v("description")} error={errors.description} />
      <TextareaField
        name="options"
        label="Opções (uma por linha)"
        rows={4}
        required
        defaultValue={v("options")}
        hint="Por exemplo, o nome de cada chapa, ou Sim / Não / Abstenção."
        error={errors.options}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="opensAt" type="datetime-local" label="Abre em" required defaultValue={v("opensAt", defaultOpens)} error={errors.opensAt} />
        <TextField name="closesAt" type="datetime-local" label="Fecha em" required defaultValue={v("closesAt", defaultCloses)} error={errors.closesAt} />
        <TextField
          name="maxChoices"
          label="Escolhas por pessoa"
          inputMode="numeric"
          defaultValue={v("maxChoices", "1")}
          error={errors.maxChoices}
        />
      </div>
      <p className="text-sm text-sepia-escuro">
        Voto secreto: o portal guarda quem votou, nunca em quê. O resultado só aparece depois do horário de fechamento,
        para todos, inclusive para a gestão. Depois de criada, a votação não se edita; dá para cancelar.
      </p>
      <div>
        <SubmitButton pendingLabel="Criando…">Criar votação</SubmitButton>
      </div>
    </form>
  );
}

export function VoteForm({
  pollId,
  options,
  maxChoices,
}: {
  pollId: string;
  options: { id: string; label: string }[];
  maxChoices: number;
}) {
  const [state, formAction] = useActionState(castVote, initialFormState);
  const multiple = maxChoices > 1;
  if (state.status === "success") return <Feedback state={state} />;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <input type="hidden" name="pollId" value={pollId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">
          {multiple ? `Escolha até ${maxChoices} opções` : "Escolha uma opção"}
        </legend>
        {options.map((option) => (
          <label key={option.id} className="flex items-center gap-3 rounded-sm border border-sepia bg-papel p-3">
            <input
              type={multiple ? "checkbox" : "radio"}
              name="optionId"
              value={option.id}
              required={!multiple}
              className="size-5 accent-verde"
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-sepia-escuro">O voto não pode ser mudado depois de enviado.</p>
      <div>
        <SubmitButton pendingLabel="Registrando…">Votar</SubmitButton>
      </div>
    </form>
  );
}

export function PeriodForm({ documents }: { documents: Option[] }) {
  const [state, formAction] = useActionState(approvePeriod, initialFormState);
  const errors = state.fieldErrors ?? {};
  const v = (key: string) => state.values?.[key] ?? "";
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <TextField name="label" label="Período" required maxLength={60} defaultValue={v("label")} hint="Ex.: 1º trimestre de 2026" error={errors.label} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="start" type="date" label="De" required defaultValue={v("start")} error={errors.start} />
        <TextField name="end" type="date" label="Até" required defaultValue={v("end")} error={errors.end} />
      </div>
      <SelectField name="documentId" label="Ata ou parecer (opcional)" defaultValue={v("documentId")} error={errors.documentId}>
        <option value="">Nenhum</option>
        {documents.map((doc) => (
          <option key={doc.id} value={doc.id}>
            {doc.name}
          </option>
        ))}
      </SelectField>
      <TextareaField name="notes" label="Observações (opcional)" rows={2} defaultValue={v("notes")} error={errors.notes} />
      <p className="text-sm text-sepia-escuro">
        Os totais do livro-caixa no período ficam registrados na aprovação. Só períodos já encerrados; uma vez aprovado, o
        período não se reabre.
      </p>
      <div>
        <SubmitButton pendingLabel="Aprovando…">Aprovar contas do período</SubmitButton>
      </div>
    </form>
  );
}

export function ObligationForm() {
  const [state, formAction] = useActionState(addObligation, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <TextField
          name="obligationTitle"
          label="Obrigação"
          required
          maxLength={120}
          defaultValue={state.values?.obligationTitle}
          hint="Ex.: Assembleia geral ordinária"
          error={errors.obligationTitle || undefined}
        />
        <TextField name="dueOn" type="date" label="Prazo" required defaultValue={state.values?.dueOn} error={errors.dueOn || undefined} />
      </div>
      <TextareaField
        name="obligationDescription"
        label="Detalhes (opcional)"
        rows={2}
        defaultValue={state.values?.obligationDescription}
        error={errors.obligationDescription || undefined}
      />
      <div>
        <SubmitButton variant="outline" pendingLabel="Salvando…">
          Incluir no calendário
        </SubmitButton>
      </div>
    </form>
  );
}

export function ObligationActions({ obligationId, done, title }: { obligationId: string; done: boolean; title: string }) {
  const [toggleState, toggleAction] = useActionState(toggleObligation, initialFormState);
  const [removeState, removeAction] = useActionState(removeObligation, initialFormState);
  const error = [toggleState, removeState].find((state) => state.status === "error")?.message;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <form action={toggleAction}>
        <input type="hidden" name="obligationId" value={obligationId} />
        <input type="hidden" name="done" value={done ? "0" : "1"} />
        <SubmitButton variant="outline" pendingLabel="Salvando…" ariaLabel={`${done ? "Reabrir" : "Marcar como cumprida"}: ${title}`}>
          {done ? "Reabrir" : "Cumprida"}
        </SubmitButton>
      </form>
      <form action={removeAction}>
        <input type="hidden" name="obligationId" value={obligationId} />
        <SubmitButton variant="outline" pendingLabel="Removendo…" ariaLabel={`Remover: ${title}`}>
          Remover
        </SubmitButton>
      </form>
      {error ? <span className="text-sm font-semibold text-vinho">{error}</span> : null}
    </span>
  );
}

type Seat = { key: number; office: string; memberId: string; roleKey: string };
const DEFAULT_SEATS = ["Presidente", "Vice-presidente", "Tesoureiro", "Secretário"];
const ROLE_SUGGESTION: Record<string, string> = { presidente: "presidente", tesoureiro: "tesoureiro" };

export function BoardForm({
  members,
  polls,
  roles,
}: {
  members: Option[];
  polls: Option[];
  roles: { key: string; label: string }[];
}) {
  const [state, formAction] = useActionState(registerBoard, initialFormState);
  const [seats, setSeats] = useState<Seat[]>(
    DEFAULT_SEATS.map((office, index) => ({
      key: index,
      office,
      memberId: "",
      roleKey: ROLE_SUGGESTION[office.toLowerCase()] ?? "diretoria",
    })),
  );
  const errors = state.fieldErrors ?? {};
  const v = (key: string) => state.values?.[key] ?? "";
  const update = (key: number, patch: Partial<Seat>) =>
    setSeats((current) => current.map((seat) => (seat.key === key ? { ...seat, ...patch } : seat)));

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <TextField name="label" label="Nome da chapa ou gestão" required maxLength={80} defaultValue={v("label")} error={errors.label} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="startsOn" type="date" label="Início do mandato" required defaultValue={v("startsOn")} error={errors.startsOn} />
        <TextField name="endsOn" type="date" label="Fim (opcional)" defaultValue={v("endsOn")} error={errors.endsOn} />
        <SelectField name="pollId" label="Eleita na votação (opcional)" defaultValue={v("pollId")}>
          <option value="">Nenhuma</option>
          {polls.map((poll) => (
            <option key={poll.id} value={poll.id}>
              {poll.name}
            </option>
          ))}
        </SelectField>
      </div>
      <fieldset className="flex flex-col gap-3 rounded-sm border border-sepia p-4">
        <legend className="px-2 font-semibold">Cargos</legend>
        {seats.map((seat, index) => (
          <div key={seat.key} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <div className="flex flex-col gap-1">
              <label htmlFor={`seat-office-${seat.key}`} className="font-semibold">
                Cargo {index + 1}
              </label>
              <input
                id={`seat-office-${seat.key}`}
                name="seatOffice"
                value={seat.office}
                onChange={(event) => update(seat.key, { office: event.target.value })}
                maxLength={60}
                className="block min-h-11 w-full rounded-sm border-2 border-sepia bg-creme px-3 py-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`seat-member-${seat.key}`} className="font-semibold">
                Pessoa
              </label>
              <select
                id={`seat-member-${seat.key}`}
                name="seatMember"
                value={seat.memberId}
                onChange={(event) => update(seat.key, { memberId: event.target.value })}
                className="block min-h-11 w-full rounded-sm border-2 border-sepia bg-creme px-3 py-2"
              >
                <option value="">Escolha…</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`seat-role-${seat.key}`} className="font-semibold">
                Função no portal
              </label>
              <select
                id={`seat-role-${seat.key}`}
                name="seatRole"
                value={seat.roleKey}
                onChange={(event) => update(seat.key, { roleKey: event.target.value })}
                className="block min-h-11 w-full rounded-sm border-2 border-sepia bg-creme px-3 py-2"
              >
                <option value="">Nenhuma</option>
                {roles.map((role) => (
                  <option key={role.key} value={role.key}>
                    {role.label}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="outline"
              type="button"
              aria-label={`Remover cargo ${index + 1}`}
              onClick={() => setSeats((current) => current.filter((item) => item.key !== seat.key))}
            >
              Remover
            </Button>
          </div>
        ))}
        <div>
          <Button
            variant="outline"
            type="button"
            onClick={() =>
              setSeats((current) => [...current, { key: Math.max(-1, ...current.map((s) => s.key)) + 1, office: "", memberId: "", roleKey: "" }])
            }
          >
            Adicionar cargo
          </Button>
        </div>
      </fieldset>
      <p className="text-sm text-sepia-escuro">
        Ao registrar, a diretoria anterior se encerra na véspera do início desta. A função no portal (Etapa 3) vale só na
        Associação e termina com o mandato.
      </p>
      <div>
        <SubmitButton pendingLabel="Registrando…">Registrar diretoria</SubmitButton>
      </div>
    </form>
  );
}
