"use client";

import { useActionState, useRef } from "react";
import { Button, Panel } from "../ui";
import { DeleteDialog } from "../delete-dialog";
import { AgreementEditorTools } from "./agreement-editor-tools";
import { deleteTemplate, saveTemplate } from "@/lib/agreement-template-actions";
import type { AgreementKind, AgreementTemplate } from "@/lib/agreements";

/** Add or change a contract or proposal template. Fields such as {client_company} are kept as typed. */
export function TemplateForm({ template, kind }: { template?: AgreementTemplate; kind: AgreementKind }) {
  const [state, action, pending] = useActionState(saveTemplate.bind(null, template?.id ?? null), {});
  const box = useRef<HTMLTextAreaElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const error = (field: string) => state.fields?.[field]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    {!template && <input type="hidden" name="kind" value={kind} />}
    <label className="field">Template name<input ref={name} name="name" required maxLength={180} defaultValue={template?.name} placeholder="Roof replacement contract" aria-invalid={Boolean(error("name")) || undefined} />
      {error("name") && <small className="field-error">{error("name")}</small>}</label>
    <div className="field">
      <label htmlFor="template-content">Text</label>
      <AgreementEditorTools kind={template?.kind ?? kind} box={box} title={() => name.current?.value ?? ""} />
      <textarea ref={box} id="template-content" name="content" required rows={18} maxLength={60000} defaultValue={template?.content ?? ""}
        placeholder="Write the terms as plain text. Insert fields such as {client_company}; they are filled in when the contract is sent." aria-invalid={Boolean(error("content")) || undefined} />
      {error("content") && <small className="field-error">{error("content")}</small>}
    </div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : template ? "Save template" : "Add template"}</Button></div>
  </form></Panel>;
}

export function DeleteTemplate({ template }: { template: AgreementTemplate }) {
  return <DeleteDialog label="Delete template" title={`Delete “${template.name}”?`}
    description="Contracts already written from it keep their text. This can't be undone." action={deleteTemplate.bind(null, template.id)} />;
}
