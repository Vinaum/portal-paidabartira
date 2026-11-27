"use client";

import { useActionState } from "react";

import { CheckboxField } from "@/components/ui/form-fields";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { initialFormState, type FormState } from "@/lib/form";

/**
 * Exclusão definitiva: diferente de encerrar, despublicar ou cancelar.
 * Pede uma confirmação explícita, que o servidor confere de novo.
 */
export function DeleteForm({
  action,
  hidden,
  title,
  description,
  buttonLabel,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  title: string;
  description: string;
  buttonLabel: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p>{description}</p>
      {state.status === "error" && state.message ? <Notice tone="error">{state.message}</Notice> : null}
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <CheckboxField name="confirm" required>
        Entendo que a exclusão é definitiva e não pode ser desfeita.
      </CheckboxField>
      <div>
        <SubmitButton variant="outline" pendingLabel="Excluindo…">
          {buttonLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
