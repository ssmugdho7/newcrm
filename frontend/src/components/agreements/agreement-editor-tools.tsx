"use client";

import { useEffect, useId, useRef, useState, useTransition, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Braces, FileText, Save, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import { loadTemplate, mergeFields, saveAsTemplate, searchTemplates, type TemplateState } from "@/lib/agreement-template-actions";
import type { AgreementKind, AgreementTemplate, MergeField } from "@/lib/agreements";

type Box = RefObject<HTMLTextAreaElement | null>;

/** Puts text where the cursor is in the terms box (or replaces the whole text), then moves the cursor after it. */
function insertAt(box: HTMLTextAreaElement, text: string, replace = false) {
  const start = replace ? 0 : box.selectionStart ?? box.value.length;
  const end = replace ? box.value.length : box.selectionEnd ?? box.value.length;
  box.setRangeText(text, start, end, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.focus();
}

/**
 * Tools above the terms box: insert a template (after previewing it), insert a merge field such as
 * {client_company}, and save what is written as a new template.
 */
export function AgreementEditorTools({ kind, box, title }: { kind: AgreementKind; box: Box; title: () => string }) {
  const [open, setOpen] = useState<"templates" | "fields" | null>(null);
  const [saved, setSaved] = useState<TemplateState>({});
  const [busy, start] = useTransition();
  const save = () => {
    const content = box.current?.value.trim() ?? "";
    if (!content) { setSaved({ message: "Write the terms first, then save them as a template." }); return; }
    const name = window.prompt("Name this template", title().slice(0, 180));
    if (!name?.trim()) return;
    start(async () => setSaved(await saveAsTemplate(kind, name, content)));
  };
  return <div className="editor-tools">
    <Button type="button" size="compact" onClick={() => setOpen("templates")}><FileText size={15} aria-hidden="true" /> Templates</Button>
    <Button type="button" size="compact" onClick={() => setOpen("fields")}><Braces size={15} aria-hidden="true" /> Insert field</Button>
    <Button type="button" size="compact" disabled={busy} onClick={save}><Save size={15} aria-hidden="true" /> {busy ? "Saving…" : "Save as template"}</Button>
    {saved.message && <p role={saved.saved ? "status" : "alert"} className={saved.saved ? "field-hint" : "field-error"}>{saved.message}</p>}
    {open === "templates" && createPortal(<TemplateDialog kind={kind} onClose={() => setOpen(null)} onPick={(text, replace) => { if (box.current) insertAt(box.current, text, replace); setOpen(null); }} />, document.body)}
    {open === "fields" && createPortal(<FieldDialog kind={kind} onClose={() => setOpen(null)} onPick={(key) => { if (box.current) insertAt(box.current, `{${key}}`); setOpen(null); }} />, document.body)}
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
  return <div className="saved-reply-head"><h2 id={id}>{title}</h2>
    <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={18} aria-hidden="true" /></button></div>;
}

function TemplateDialog({ kind, onClose, onPick }: { kind: AgreementKind; onClose: () => void; onPick: (text: string, replace: boolean) => void }) {
  const modal = useModal();
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [templates, setTemplates] = useState<AgreementTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: number; content: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const timer = window.setTimeout(() => start(async () => {
      const result = await searchTemplates(kind, query);
      if ("error" in result) { setError(result.error); return; }
      setError(null);
      setTemplates(result.data);
    }), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [kind, query]);

  const show = (id: number) => {
    if (preview?.id === id) { setPreview(null); return; }
    start(async () => {
      const result = await loadTemplate(id);
      if (result.message) setError(result.message);
      else setPreview({ id, content: result.content ?? "" });
    });
  };

  return <dialog ref={modal} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <DialogHead id={titleId} title={`${kind === "contract" ? "Contract" : "Proposal"} templates`} close={() => modal.current?.close()} />
    <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search templates</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates" maxLength={100} autoFocus
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    <p className="muted saved-reply-count" role="status">{error ?? (templates === null ? "Loading…" : `${templates.length} ${templates.length === 1 ? "template" : "templates"}. Choose one to preview it.`)}</p>
    <ul className="saved-reply-results" aria-busy={pending || undefined}>
      {(templates ?? []).map((template) => <li key={template.id}>
        <div className="saved-reply-row">
          <button type="button" className="saved-reply-name" aria-expanded={preview?.id === template.id} onClick={() => show(template.id)}>
            <strong>{template.name}</strong><span>{template.excerpt}</span>
          </button>
        </div>
        {preview?.id === template.id && <>
          <p className="saved-reply-preview template-preview">{preview.content}</p>
          <div className="form-actions template-insert">
            <Button type="button" size="compact" onClick={() => onPick(preview.content, false)}>Insert at cursor</Button>
            <Button type="button" size="compact" variant="primary" onClick={() => onPick(preview.content, true)}>Replace the text</Button>
          </div>
        </>}
      </li>)}
    </ul>
    {templates?.length === 0 && <p className="muted">No template matches. Save one from a contract, or add one under Templates.</p>}
  </dialog>;
}

function FieldDialog({ kind, onClose, onPick }: { kind: AgreementKind; onClose: () => void; onPick: (key: string) => void }) {
  const modal = useModal();
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [fields, setFields] = useState<MergeField[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    mergeFields(kind).then((result) => {
      if (!live) return;
      if ("error" in result) setError(result.error);
      else setFields(result.data);
    });
    return () => { live = false; };
  }, [kind]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (fields ?? []).filter((field) => words.every((word) => `${field.label} ${field.key}`.toLowerCase().includes(word)));
  return <dialog ref={modal} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <DialogHead id={titleId} title="Insert a field" close={() => modal.current?.close()} />
    <p className="muted saved-reply-count">Fields are filled in from the customer and this {kind} when you send it. Initials are filled in when the customer signs. An administrator can add more under Custom fields.</p>
    <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search fields</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search fields, like name or address" maxLength={60} autoFocus
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    {error && <p className="field-error" role="alert">{error}</p>}
    <ul className="saved-reply-results">
      {shown.map((field) => <li key={field.key}><div className="saved-reply-row">
        <button type="button" className="saved-reply-name" onClick={() => onPick(field.key)} aria-label={`Insert ${field.label}`}>
          <strong>{field.label}</strong><span><code>{`{${field.key}}`}</code></span>
        </button></div></li>)}
    </ul>
    {fields !== null && shown.length === 0 && <p className="muted">No field matches.</p>}
  </dialog>;
}
