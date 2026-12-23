"use client";

import { useEffect, useId, useRef, useState, useTransition, type RefObject } from "react";
import type { ContractEditorApi } from "./contract-text-editor";
import { createPortal, flushSync } from "react-dom";
import { Braces, FileText, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { Button, buttonClass } from "@/components/ui";
import { loadTemplate, mergeFields, removeTemplate, saveAsTemplate, searchTemplates, type TemplateState } from "@/lib/agreement-template-actions";
import { saveFieldDefinition } from "@/lib/custom-field-actions";
import { fieldTypeLabels, type CustomFieldType } from "@/lib/custom-fields";
import type { AgreementKind, AgreementTemplate, ContentFormat, MergeField } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

type Editor = RefObject<ContractEditorApi | null>;

/**
 * Tools above the terms: insert a template (after previewing it), insert a merge field such as
 * {client_company}, and save what is written as a new template.
 */
export function AgreementEditorTools({ kind, editor, title }: { kind: AgreementKind; editor: Editor; title: () => string }) {
  const t = useT();
  const [open, setOpen] = useState<"templates" | "fields" | null>(null);
  const [saved, setSaved] = useState<TemplateState>({});
  const [busy, start] = useTransition();
  /** The page behind an open dialog can't be typed in, so the dialog has to be gone before the text goes in. */
  const closed = () => flushSync(() => setOpen(null));
  const save = () => {
    const current = editor.current?.value();
    if (!current?.content.trim()) { setSaved({ message: t("Write the terms first, then save them as a template.") }); return; }
    const name = window.prompt(t("Name this template"), title().slice(0, 180));
    if (!name?.trim()) return;
    start(async () => setSaved(await saveAsTemplate(kind, name, current.content, current.format)));
  };
  return <div className="editor-tools">
    <Button type="button" size="compact" onClick={() => setOpen("templates")}><FileText size={15} aria-hidden="true" /> {t("Templates")}</Button>
    <Button type="button" size="compact" onClick={() => setOpen("fields")}><Braces size={15} aria-hidden="true" /> {t("Insert field")}</Button>
    <Button type="button" size="compact" disabled={busy} onClick={save}><Save size={15} aria-hidden="true" /> {busy ? t("Saving…") : t("Save as template")}</Button>
    {saved.message && <p role={saved.saved ? "status" : "alert"} className={saved.saved ? "field-hint" : "field-error"}>{t(saved.message)}</p>}
    {open === "templates" && createPortal(<TemplateDialog kind={kind} onClose={() => setOpen(null)} onPick={(text, format, replace) => { closed(); editor.current?.insertTemplate(text, format, replace); }} />, document.body)}
    {open === "fields" && createPortal(<FieldDialog kind={kind} onClose={() => setOpen(null)} onPick={(key) => { closed(); editor.current?.insertField(key); }} />, document.body)}
  </div>;
}

function useModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const instance = dialog.current;
    if (instance && !instance.open) instance.showModal();
  }, []);
  return dialog;
}

function DialogHead({ id, title, close }: { id: string; title: string; close: () => void }) {
  const t = useT();
  return <div className="saved-reply-head"><h2 id={id}>{title}</h2>
    <button type="button" className="icon-button" aria-label={t("Close")} onClick={close}><X size={18} aria-hidden="true" /></button></div>;
}

function TemplateDialog({ kind, onClose, onPick }: { kind: AgreementKind; onClose: () => void; onPick: (text: string, format: ContentFormat, replace: boolean) => void }) {
  const t = useT();
  const modal = useModal();
  const titleId = useId();
  return <dialog ref={modal} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <DialogHead id={titleId} title={kind === "contract" ? t("Contract templates") : t("Proposal templates")} close={() => modal.current?.close()} />
    <TemplatePicker kind={kind} onPick={onPick} focus />
  </dialog>;
}

/** Search, read and insert a template: in the dialog above the text, and on the Templates tab. */
export function TemplatePicker({ kind, onPick, focus = false }: { kind: AgreementKind; onPick: (text: string, format: ContentFormat, replace: boolean) => void; focus?: boolean }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [templates, setTemplates] = useState<AgreementTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: number; content: string; format: ContentFormat } | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [asking, setAsking] = useState<AgreementTemplate | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const timer = window.setTimeout(() => start(async () => {
      const result = await searchTemplates(kind, query);
      if ("error" in result) { setError(result.error); return; }
      setError(null);
      setTemplates(result.data);
      setCanManage(result.canManage);
    }), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [kind, query]);

  const show = (id: number) => {
    if (preview?.id === id) { setPreview(null); return; }
    start(async () => {
      const result = await loadTemplate(id);
      if (result.message) setError(result.message);
      else setPreview({ id, content: result.content ?? "", format: result.format ?? "text" });
    });
  };

  return <>
    <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search templates")}</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search templates")} maxLength={100} autoFocus={focus}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    <p className="muted saved-reply-count" role="status">{error ?? (templates === null ? t("Loading…") : templates.length === 1 ? t("{count} template. Choose one to preview it.", { count: templates.length }) : t("{count} templates. Choose one to preview it.", { count: templates.length }))}</p>
    <ul className="saved-reply-results" aria-busy={pending || undefined}>
      {(templates ?? []).map((template) => <li key={template.id}>
        <div className="saved-reply-row">
          <button type="button" className="saved-reply-name" aria-expanded={preview?.id === template.id} onClick={() => show(template.id)}>
            <strong>{template.name}</strong><span>{template.excerpt}</span>
          </button>
        </div>
        {preview?.id === template.id && <>
          {preview.format === "html"
            ? <div className="saved-reply-preview template-preview agreement-html" dangerouslySetInnerHTML={{ __html: preview.content }} />
            : <p className="saved-reply-preview template-preview">{preview.content}</p>}
          <div className="form-actions template-insert">
            <Button type="button" size="compact" onClick={() => onPick(preview.content, preview.format, false)}>{t("Insert at cursor")}</Button>
            <Button type="button" size="compact" variant="primary" onClick={() => onPick(preview.content, preview.format, true)}>{t("Replace the text")}</Button>
            {canManage && <span className="template-manage"><a className={buttonClass({ size: "compact", variant: "ghost" })} href={`/admin/agreements/templates/${template.id}`} target="_blank" rel="noopener noreferrer"><Pencil size={14} aria-hidden="true" />{t("Edit template")}</a>
              <Button type="button" size="compact" variant="ghost" className="danger-text" onClick={() => setAsking(template)}><Trash2 size={14} aria-hidden="true" />{t("Delete template")}</Button></span>}
          </div>
        </>}
      </li>)}
    </ul>
    {templates?.length === 0 && <p className="muted">{t("No template matches. Save one from a contract, or add one under Templates.")}</p>}
    {/* What is typed in the prompt isn't part of the contract around it. */}
    {asking && <span onChange={(event) => event.stopPropagation()}>{createPortal(<DeletePrompt title={t("Delete “{name}”?", { name: asking.name })} description={t("Contracts already written from it keep their text. This can't be undone.")} submitLabel={t("Delete template")}
      action={async (state, data) => { const result = await removeTemplate(asking.id, state, data); if (result.saved) { setPreview(null); setTemplates((now) => now?.filter(({ id }) => id !== asking.id) ?? null); } return result; }} onClose={() => setAsking(null)} />, document.body)}</span>}
  </>;
}

function FieldDialog({ kind, onClose, onPick }: { kind: AgreementKind; onClose: () => void; onPick: (key: string) => void }) {
  const t = useT();
  const modal = useModal();
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [fields, setFields] = useState<MergeField[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canAdd, setCanAdd] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let live = true;
    mergeFields(kind).then((result) => {
      if (!live) return;
      if ("error" in result) setError(result.error);
      else { setFields(result.data); setCanAdd(result.can_add); }
    });
    return () => { live = false; };
  }, [kind]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (fields ?? []).filter((field) => words.every((word) => `${field.label} ${field.key}`.toLowerCase().includes(word)));
  return <dialog ref={modal} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <DialogHead id={titleId} title={t("Insert a field")} close={() => modal.current?.close()} />
    <p className="muted saved-reply-count">{t("Fields are filled in from the customer and this {kind} when you send it. Initials are filled in when the customer signs. An administrator can add more under Custom fields.", { kind })}</p>
    <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search fields")}</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search fields, like name or address")} maxLength={60} autoFocus
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    {error && <p className="field-error" role="alert">{t(error)}</p>}
    <ul className="saved-reply-results">
      {shown.map((field) => <li key={field.key}><div className="saved-reply-row">
        <button type="button" className="saved-reply-name" onClick={() => onPick(field.key)} aria-label={t("Insert {label}", { label: t(field.label) })}>
          <strong>{t(field.label)}</strong><span><code>{`{${field.key}}`}</code></span>
        </button></div></li>)}
    </ul>
    {fields !== null && shown.length === 0 && <p className="muted">{t("No field matches.")}</p>}
    {canAdd && (adding ? <NewField kind={kind} name={query} onAdded={onPick} onCancel={() => setAdding(false)} />
      : <div className="form-actions template-insert"><Button type="button" size="compact" onClick={() => setAdding(true)}><Plus size={15} aria-hidden="true" />{t("New field")}</Button>
        <a className={buttonClass({ size: "compact", variant: "ghost" })} href="/admin/custom-fields" target="_blank" rel="noopener noreferrer">{t("Change or delete fields")}</a></div>)}
  </dialog>;
}

/** Adds one of the company's own fields and puts it in the text. Its value is asked under "More details" on each contract. */
function NewField({ kind, name, onAdded, onCancel }: { kind: AgreementKind; name: string; onAdded: (key: string) => void; onCancel: () => void }) {
  const t = useT();
  const [type, setType] = useState<CustomFieldType>("text");
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  const save = (form: HTMLFormElement) => {
    const data = new FormData(form);
    data.set("record_type", kind);
    start(async () => {
      const result = await saveFieldDefinition(null, {}, data);
      if (!result.saved) { setMessage(result.message); return; }
      const list = await mergeFields(kind);
      const wanted = `${kind === "contract" ? "Contract" : "Proposal"} field: ${String(data.get("name")).trim()}`;
      const added = "data" in list ? list.data.find(({ label }) => label === wanted) : undefined;
      if (added) onAdded(added.key); else setMessage("The field was added. Close this and open it again to insert it.");
    });
  };
  return <form className="form-stack new-merge-field" onChange={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); save(event.currentTarget); }}>
    <div className="form-grid">
      <label className="field">{t("Field name")}<input name="name" required maxLength={100} defaultValue={name} autoFocus placeholder={t("Down payment")} /></label>
      <label className="field">{t("Type")}<select name="type" value={type} onChange={(event) => setType(event.target.value as CustomFieldType)}>{(Object.keys(fieldTypeLabels) as CustomFieldType[]).map((key) => <option key={key} value={key}>{t(fieldTypeLabels[key])}</option>)}</select></label>
    </div>
    {(type === "select" || type === "multiselect") && <label className="field">{t("Choices, one on each line")}<textarea name="options" rows={3} required /></label>}
    <p className="field-hint">{kind === "contract" ? t("You fill it in under Contract information on each contract.") : t("You fill it in under Proposal information on each proposal.")}</p>
    {message && <p className="field-error" role="alert">{t(message)}</p>}
    <div className="form-actions template-insert"><Button type="button" size="compact" onClick={onCancel}>{t("Cancel")}</Button><Button size="compact" variant="primary" disabled={busy}>{busy ? t("Saving…") : t("Add and insert")}</Button></div>
  </form>;
}
