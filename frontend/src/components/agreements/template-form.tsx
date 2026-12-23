"use client";

import { useActionState, useRef } from "react";
import { Button, Panel } from "../ui";
import { DeleteDialog } from "../delete-dialog";
import { AgreementEditorTools } from "./agreement-editor-tools";
import { ContractTextEditor, type ContractEditorApi } from "./contract-text-editor";
import { deleteTemplate, saveTemplate } from "@/lib/agreement-template-actions";
import type { AgreementKind, AgreementTemplate } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

/** Add or change a contract or proposal template. Fields such as {client_company} are kept as typed. */
export function TemplateForm({ template, kind }: { template?: AgreementTemplate; kind: AgreementKind }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveTemplate.bind(null, template?.id ?? null), {});
  const box = useRef<ContractEditorApi>(null);
  const name = useRef<HTMLInputElement>(null);
  const error = (field: string) => state.fields?.[field]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    {!template && <input type="hidden" name="kind" value={kind} />}
    <label className="field">{t("Template name")}<input ref={name} name="name" required maxLength={180} defaultValue={template?.name} placeholder={t("Roof replacement contract")} aria-invalid={Boolean(error("name")) || undefined} />
      {error("name") && <small className="field-error">{t(error("name"))}</small>}</label>
    <ContractTextEditor id="template-content" label={t("Text")} api={box} defaultValue={template?.content ?? ""} defaultFormat={template ? template.content_format ?? "text" : "html"}
      tools={<AgreementEditorTools kind={template?.kind ?? kind} editor={box} title={() => name.current?.value ?? ""} />}
      placeholder={t("Write the terms as plain text. Insert fields such as {client_company}; they are filled in when the contract is sent.")} invalid={Boolean(error("content"))} />
    {error("content") && <small className="field-error">{t(error("content"))}</small>}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : template ? t("Save template") : t("Add template")}</Button></div>
  </form></Panel>;
}

export function DeleteTemplate({ template }: { template: AgreementTemplate }) {
  const t = useT();
  return <DeleteDialog label={t("Delete template")} title={t("Delete “{name}”?", { name: template.name })}
    description={t("Contracts already written from it keep their text. This can't be undone.")} action={deleteTemplate.bind(null, template.id)} />;
}
