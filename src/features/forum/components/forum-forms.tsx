"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { CheckboxField, SelectField, TextareaField } from "@/components/ui/form-fields";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { initialFormState, type FormState } from "@/lib/form";
import { shrinkImage } from "@/lib/shrink-image";

import {
  addPostPhotos,
  createTopic,
  deletePost,
  editPost,
  editTopicTitle,
  moderateTopic,
  removePostPhoto,
  replyToTopic,
  saveCategory,
  setPostHidden,
} from "../actions";
import { MAX_PHOTOS, POST_BODY_MAX, TOPIC_TITLE_MAX } from "../schemas";

function StatusNotice({ state }: { state: FormState }) {
  if (!state.message) return null;
  return <Notice tone={state.status === "error" ? "error" : "success"}>{state.message}</Notice>;
}

/** Campo de fotos: reduz cada imagem no aparelho antes de enviar. */
function PhotosInput({ max = MAX_PHOTOS, required = false }: { max?: number; required?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const files = [...(input.files ?? [])];
    if (files.length > max) {
      setError(`Escolha até ${max} ${max === 1 ? "foto" : "fotos"}.`);
      input.value = "";
      return;
    }
    setError(null);
    const transfer = new DataTransfer();
    for (const file of files) transfer.items.add(await shrinkImage(file));
    input.files = transfer.files;
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="photos" className="font-semibold">
        Fotos {required ? "" : "(opcional, "}até {max}
        {required ? "" : ")"}
      </label>
      <input
        id="photos"
        type="file"
        name="photos"
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        required={required}
        onChange={onChange}
        aria-describedby={error ? "photos-erro" : undefined}
      />
      {error ? (
        <p id="photos-erro" role="alert" className="text-sm font-semibold text-vinho">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function NewTopicForm({
  categories,
  defaultCategoryId,
}: {
  categories: { id: string; name: string }[];
  defaultCategoryId: string;
}) {
  const [state, formAction] = useActionState(createTopic, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.status === "error" && state.message ? <Notice tone="error">{state.message}</Notice> : null}
      <SelectField
        name="categoryId"
        label="Categoria"
        required
        defaultValue={state.values?.categoryId ?? defaultCategoryId}
        error={errors.categoryId}
      >
        <option value="">Escolha…</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </SelectField>
      <TextField
        name="title"
        label="Título"
        required
        maxLength={TOPIC_TITLE_MAX}
        defaultValue={state.values?.title}
        error={errors.title}
      />
      <TextareaField
        name="body"
        label="Mensagem"
        rows={8}
        required
        maxLength={POST_BODY_MAX}
        defaultValue={state.values?.body}
        error={errors.body}
      />
      <PhotosInput />
      <p className="text-sm text-sepia-escuro">
        Só integrantes leem. Evite expor dados de terceiros (telefone, endereço, fotos de quem não quer aparecer).
      </p>
      <div>
        <SubmitButton pendingLabel="Publicando…">Abrir tópico</SubmitButton>
      </div>
    </form>
  );
}

export function ReplyForm({ topicId }: { topicId: string }) {
  const [state, formAction] = useActionState(replyToTopic, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      <StatusNotice state={state} />
      <input type="hidden" name="topicId" value={topicId} />
      <TextareaField
        name="body"
        label="Responder"
        rows={4}
        required
        maxLength={POST_BODY_MAX}
        defaultValue={state.status === "error" ? state.values?.body : undefined}
        error={state.fieldErrors?.body}
      />
      <PhotosInput />
      <div>
        <SubmitButton pendingLabel="Enviando…">Responder</SubmitButton>
      </div>
    </form>
  );
}

export function EditPostForm({ postId, body }: { postId: string; body: string }) {
  const [state, formAction] = useActionState(editPost, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <StatusNotice state={state} />
      <input type="hidden" name="postId" value={postId} />
      <TextareaField
        name="body"
        label="Mensagem"
        rows={8}
        required
        maxLength={POST_BODY_MAX}
        defaultValue={state.values?.body ?? body}
        error={state.fieldErrors?.body}
      />
      <div>
        <SubmitButton pendingLabel="Salvando…">Salvar mensagem</SubmitButton>
      </div>
    </form>
  );
}

export function EditTitleForm({ topicId, title }: { topicId: string; title: string }) {
  const [state, formAction] = useActionState(editTopicTitle, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <StatusNotice state={state} />
      <input type="hidden" name="topicId" value={topicId} />
      <TextField
        name="title"
        label="Título do tópico"
        required
        maxLength={TOPIC_TITLE_MAX}
        defaultValue={state.values?.title ?? title}
        error={state.fieldErrors?.title}
      />
      <div>
        <SubmitButton variant="outline" pendingLabel="Salvando…">
          Salvar título
        </SubmitButton>
      </div>
    </form>
  );
}

export function AddPhotosForm({ postId, free }: { postId: string; free: number }) {
  const [state, formAction] = useActionState(addPostPhotos, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <StatusNotice state={state} />
      <input type="hidden" name="postId" value={postId} />
      <PhotosInput max={free} required />
      <div>
        <SubmitButton variant="outline" pendingLabel="Enviando…">
          Anexar
        </SubmitButton>
      </div>
    </form>
  );
}

export function RemovePhotoForm({ postId, photoId }: { postId: string; photoId: string }) {
  const [state, formAction] = useActionState(removePostPhoto, initialFormState);
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="photoId" value={photoId} />
      <SubmitButton variant="outline" pendingLabel="Removendo…">
        Remover foto
      </SubmitButton>
      {state.status === "error" ? <span className="text-sm font-semibold text-vinho">{state.message}</span> : null}
    </form>
  );
}

export function DeletePostForm({ id }: { id: string }) {
  const [state, formAction] = useActionState(deletePost, initialFormState);
  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="outline" pendingLabel="Apagando…">
        Apagar
      </SubmitButton>
      {state.status === "error" ? <span className="text-sm font-semibold text-vinho">{state.message}</span> : null}
    </form>
  );
}

export function HidePostForm({ postId, hidden }: { postId: string; hidden: boolean }) {
  const [state, formAction] = useActionState(setPostHidden, initialFormState);
  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="hidden" value={hidden ? "0" : "1"} />
      <SubmitButton variant="outline" pendingLabel="Salvando…">
        {hidden ? "Reexibir" : "Ocultar"}
      </SubmitButton>
      {state.status === "error" ? <span className="text-sm font-semibold text-vinho">{state.message}</span> : null}
    </form>
  );
}

const MODERATION_LABELS = {
  pin: "Fixar no alto",
  unpin: "Desafixar",
  lock: "Fechar para respostas",
  unlock: "Reabrir",
  hide: "Ocultar tópico",
  unhide: "Reexibir tópico",
} as const;

export function ModerationForms({ topicId, pinned, locked, hidden }: { topicId: string; pinned: boolean; locked: boolean; hidden: boolean }) {
  const [state, formAction] = useActionState(moderateTopic, initialFormState);
  const button = (action: keyof typeof MODERATION_LABELS) => (
    <form action={formAction}>
      <input type="hidden" name="topicId" value={topicId} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="reason" value="" />
      <SubmitButton variant="outline" pendingLabel="Salvando…">
        {MODERATION_LABELS[action]}
      </SubmitButton>
    </form>
  );
  return (
    <div className="flex flex-col gap-4">
      <StatusNotice state={state} />
      <div className="flex flex-wrap gap-3">
        {button(pinned ? "unpin" : "pin")}
        {button(locked ? "unlock" : "lock")}
        {hidden ? button("unhide") : null}
      </div>
      {!hidden ? (
        <form action={formAction} className="flex flex-col gap-3">
          <input type="hidden" name="topicId" value={topicId} />
          <input type="hidden" name="action" value="hide" />
          <TextField name="reason" label="Motivo para ocultar (visível a quem escreveu)" maxLength={200} error={state.fieldErrors?.reason} />
          <div>
            <SubmitButton variant="outline" pendingLabel="Salvando…">
              {MODERATION_LABELS.hide}
            </SubmitButton>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export type CategoryFormValues = { id: string; name: string; description: string; position: string; isActive: boolean };
const EMPTY_CATEGORY: CategoryFormValues = { id: "", name: "", description: "", position: "100", isActive: true };

export function CategoryForm({ category = EMPTY_CATEGORY }: { category?: CategoryFormValues }) {
  const [state, formAction] = useActionState(saveCategory, initialFormState);
  const errors = state.fieldErrors ?? {};
  const v = (key: "name" | "description" | "position") => state.values?.[key] ?? category[key];
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <StatusNotice state={state} />
      <input type="hidden" name="categoryId" value={category.id} />
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <TextField name="name" label="Nome" required maxLength={60} defaultValue={v("name")} error={errors.name} />
        <TextField
          name="position"
          label="Ordem"
          inputMode="numeric"
          required
          defaultValue={v("position")}
          error={errors.position}
        />
      </div>
      <TextField
        name="description"
        label="Descrição (opcional)"
        maxLength={300}
        defaultValue={v("description")}
        error={errors.description}
      />
      <CheckboxField name="isActive" defaultChecked={category.isActive}>
        Ativa (aparece para os integrantes)
      </CheckboxField>
      <div>
        <SubmitButton variant={category.id ? "outline" : "primary"} pendingLabel="Salvando…">
          {category.id ? "Salvar categoria" : "Criar categoria"}
        </SubmitButton>
      </div>
    </form>
  );
}
