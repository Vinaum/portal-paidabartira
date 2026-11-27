"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Button, buttonClass } from "@/components/ui/button";
import { CheckboxField, SelectField, TextareaField } from "@/components/ui/form-fields";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { initialFormState, type FormState } from "@/lib/form";
import { CATEGORY_LABELS, MEMBER_CATEGORIES, ROLE_LABELS, type MemberRole } from "@/lib/permissions";
import { inviteMessage, whatsappNumber, whatsappUrl } from "@/lib/whatsapp";

import { createInvitation, inviteMember, reviewRequest } from "../actions";

function Feedback({ state }: { state: FormState }) {
  if (!state.message) return null;
  return <Notice tone={state.status === "error" ? "error" : "success"}>{state.message}</Notice>;
}

export function ApproveForm({
  requestId,
  assignableRoles,
}: {
  requestId: string;
  assignableRoles: MemberRole[];
}) {
  const [state, formAction] = useActionState(reviewRequest, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <input type="hidden" name="action" value="approve" />
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="category" label="Categoria" required defaultValue="" error={errors.category}>
          <option value="" disabled>
            Escolha…
          </option>
          {MEMBER_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CATEGORY_LABELS[category]}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="role"
          label="Papel"
          defaultValue="membro"
          hint="Você só vê os papéis que pode conceder."
          error={errors.role}
        >
          {assignableRoles.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </SelectField>
      </div>
      <CheckboxField name="isFounder" error={errors.isFounder}>
        É fundador da república (só para ex-moradores)
      </CheckboxField>
      <TextareaField name="adminNotes" label="Observações internas (opcional)" rows={2} error={errors.adminNotes} />
      <div>
        <SubmitButton pendingLabel="Aprovando…">Aprovar</SubmitButton>
      </div>
    </form>
  );
}

export function RequestInfoForm({ requestId }: { requestId: string }) {
  const [state, formAction] = useActionState(reviewRequest, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <input type="hidden" name="action" value="request_info" />
      <input type="hidden" name="requestId" value={requestId} />
      <TextareaField
        name="infoRequest"
        label="O que falta saber"
        rows={3}
        required
        hint="Fica registrado aqui. O contato com a pessoa é feito por você, pelo e-mail ou telefone informado."
        error={state.fieldErrors?.infoRequest}
      />
      <div>
        <SubmitButton variant="outline">Registrar pedido de informações</SubmitButton>
      </div>
    </form>
  );
}

export function RejectForm({ requestId }: { requestId: string }) {
  const [state, formAction] = useActionState(reviewRequest, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      <input type="hidden" name="action" value="reject" />
      <input type="hidden" name="requestId" value={requestId} />
      <TextareaField
        name="adminNotes"
        label="Motivo interno (opcional)"
        rows={2}
        hint="Não é enviado à pessoa."
        error={state.fieldErrors?.adminNotes}
      />
      <div>
        <SubmitButton variant="outline" pendingLabel="Rejeitando…">
          Rejeitar
        </SubmitButton>
      </div>
    </form>
  );
}

export function ReopenForm({ requestId }: { requestId: string }) {
  const [state, formAction] = useActionState(reviewRequest, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Feedback state={state} />
      <input type="hidden" name="action" value="reopen" />
      <input type="hidden" name="requestId" value={requestId} />
      <div>
        <SubmitButton variant="outline">Voltar para análise</SubmitButton>
      </div>
    </form>
  );
}

/** Link de convite gerado: enviar pelo WhatsApp (com a mensagem pronta) ou copiar. */
export function InviteLinkPanel({ invitePath, fullName, phone }: { invitePath: string; fullName: string; phone: string }) {
  const [copied, setCopied] = useState(false);
  const inviteUrl = typeof window !== "undefined" ? window.location.origin + invitePath : invitePath;
  const hasNumber = whatsappNumber(phone) !== null;
  return (
    <div className="flex flex-col gap-3 rounded-sm border-2 border-verde bg-creme p-4">
      <a
        href={whatsappUrl(phone, inviteMessage(fullName, inviteUrl))}
        target="_blank"
        rel="noreferrer"
        className={buttonClass("primary", "self-start")}
      >
        {hasNumber ? `Enviar pelo WhatsApp para ${phone}` : "Enviar pelo WhatsApp (escolher contato)"}
      </a>
      <label htmlFor="invite-url" className="font-semibold">
        Ou copie o link
      </label>
      <input
        id="invite-url"
        readOnly
        value={inviteUrl}
        onFocus={(event) => event.currentTarget.select()}
        className="block min-h-11 w-full rounded-sm border-2 border-sepia bg-creme px-3 py-2 font-mono text-sm"
      />
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(inviteUrl);
            setCopied(true);
          }}
        >
          Copiar link
        </Button>
        <span role="status" className="text-sm">
          {copied ? "Copiado." : ""}
        </span>
      </div>
      <p className="text-sm text-sepia-escuro">
        O link dá acesso à criação da conta: envie só para a pessoa convidada. Ele expira e deixa de valer se você
        gerar outro.
      </p>
    </div>
  );
}

export function InvitationForm({
  requestId,
  resend,
  fullName,
  phone,
}: {
  requestId: string;
  resend: boolean;
  fullName: string;
  phone: string | null;
}) {
  const [state, formAction] = useActionState(createInvitation, initialFormState);
  const invitePath = state.data?.invitePath;

  return (
    <div className="flex flex-col gap-4">
      <Feedback state={state} />
      {invitePath ? <InviteLinkPanel invitePath={invitePath} fullName={fullName} phone={phone ?? ""} /> : null}
      <div className="flex flex-wrap gap-3">
        <form action={formAction}>
          <input type="hidden" name="requestId" value={requestId} />
          <input type="hidden" name="mode" value="link" />
          <SubmitButton pendingLabel="Gerando…">
            {resend ? "Gerar novo link (WhatsApp)" : "Gerar link para WhatsApp"}
          </SubmitButton>
        </form>
        <form action={formAction}>
          <input type="hidden" name="requestId" value={requestId} />
          <input type="hidden" name="mode" value="email" />
          <SubmitButton variant="outline" pendingLabel="Enviando…">
            {resend ? "Reenviar por e-mail" : "Enviar por e-mail"}
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

export function InviteMemberForm({ assignableRoles }: { assignableRoles: MemberRole[] }) {
  const [state, formAction] = useActionState(inviteMember, initialFormState);
  const errors = state.fieldErrors ?? {};
  const v = (key: string, fallback = "") => state.values?.[key] ?? fallback;
  const sent = state.status === "success";
  const invitePath = state.data?.invitePath;
  const requestId = state.data?.requestId;

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <Feedback state={state} />
        {invitePath ? (
          <InviteLinkPanel invitePath={invitePath} fullName={state.data?.fullName ?? ""} phone={state.data?.phone ?? ""} />
        ) : null}
        <p className="flex flex-wrap gap-4">
          {requestId ? (
            <Link href={`/admin/solicitacoes/${requestId}`} className="font-semibold underline">
              Ver o convite
            </Link>
          ) : null}
          <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">
            Convidar outra pessoa
          </button>
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Feedback state={state} />
      {state.status === "error" && requestId ? (
        <p>
          <Link href={`/admin/solicitacoes/${requestId}`} className="font-semibold underline">
            Abrir o convite para tentar de novo
          </Link>
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="fullName" label="Nome completo" required maxLength={120} defaultValue={v("fullName")} error={errors.fullName} />
        <TextField name="nickname" label="Apelido (opcional)" maxLength={60} defaultValue={v("nickname")} error={errors.nickname} />
        <TextField
          name="email"
          type="email"
          label="E-mail"
          required
          maxLength={254}
          autoComplete="off"
          defaultValue={v("email")}
          hint="É o login da pessoa."
          error={errors.email}
        />
        <TextField
          name="phone"
          type="tel"
          label="WhatsApp (opcional)"
          maxLength={30}
          defaultValue={v("phone")}
          hint="Com DDD. Ex.: (19) 99999-0000. Outros países: comece com +."
          error={errors.phone}
        />
        <SelectField name="category" label="Categoria" required defaultValue={v("category")} error={errors.category}>
          <option value="" disabled>
            Escolha…
          </option>
          {MEMBER_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CATEGORY_LABELS[category]}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="role"
          label="Papel"
          defaultValue={v("role", "membro")}
          hint="Você só vê os papéis que pode conceder."
          error={errors.role}
        >
          {assignableRoles.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </SelectField>
      </div>
      <CheckboxField name="isFounder" error={errors.isFounder}>
        É fundador da república (só para ex-moradores)
      </CheckboxField>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Como enviar o convite</legend>
        <label className="flex items-center gap-3">
          <input type="radio" name="mode" value="link" defaultChecked={v("mode", "link") === "link"} className="size-5 accent-verde" />
          Gerar link para enviar pelo WhatsApp
        </label>
        <label className="flex items-center gap-3">
          <input type="radio" name="mode" value="email" defaultChecked={v("mode") === "email"} className="size-5 accent-verde" />
          Enviar por e-mail (exige o e-mail do portal configurado)
        </label>
      </fieldset>
      <p className="text-sm text-sepia-escuro">
        A pessoa entra já aprovada, com a categoria e o papel escolhidos, depois de criar a senha e aceitar a política de
        privacidade. Funções nas organizações (tesoureiro, presidente…) são atribuídas depois, em Funções.
      </p>
      <div>
        <SubmitButton pendingLabel="Criando convite…">Convidar</SubmitButton>
      </div>
    </form>
  );
}
