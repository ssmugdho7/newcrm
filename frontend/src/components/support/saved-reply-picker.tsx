"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { BookOpen, MessageSquareText, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import { searchArticles } from "@/lib/knowledge-base-actions";
import { searchSavedReplies } from "@/lib/saved-reply-actions";
import type { SavedReply, SavedReplyPage } from "@/lib/saved-replies";
import { useT } from "@/components/i18n-provider";

/**
 * "Insert a saved reply" for staff answering a ticket. Search runs on the server as you type;
 * choosing a reply hands its text to the reply box, where it can still be edited before sending.
 */
export function SavedReplyPicker({ onInsert, disabled }: { onInsert: (text: string) => void; disabled?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" size="compact" disabled={disabled} onClick={() => setOpen(true)}><MessageSquareText size={15} aria-hidden="true" /> {t("Insert saved reply")}</Button>
    {/* Rendered at the end of the page, so typing in its search box never submits the reply form. */}
    {open && createPortal(<PickerDialog title={t("Insert a saved reply")} label={t("Search saved replies")} none={t("No saved reply matches. Try other words.")} find={searchSavedReplies}
      onClose={() => setOpen(false)} onPick={({ message }) => { onInsert(message); setOpen(false); }} />, document.body)}
  </>;
}

/** The legacy "Insert knowledge base link": the address of a published article, for the customer to open. */
export function ArticlePicker({ onInsert, disabled }: { onInsert: (text: string) => void; disabled?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" size="compact" disabled={disabled} onClick={() => setOpen(true)}><BookOpen size={15} aria-hidden="true" /> {t("Insert article link")}</Button>
    {open && createPortal(<PickerDialog title={t("Insert a link to an article")} label={t("Search articles")} none={t("No published article matches. Try other words.")} find={searchArticles}
      onClose={() => setOpen(false)} onPick={({ name, slug }) => { onInsert(`${name}: ${window.location.origin}/knowledge-base/article/${slug}`); setOpen(false); }} />, document.body)}
  </>;
}

type Choice = SavedReply & { slug?: string };
type Find = (query: string) => Promise<(Omit<SavedReplyPage, "data"> & { data: Choice[] }) | { error: string }>;

function PickerDialog({ title, label, none, find, onClose, onPick }: { title: string; label: string; none: string; find: Find; onClose: () => void; onPick: (choice: Choice) => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [replies, setReplies] = useState<Choice[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const instance = dialog.current;
    if (instance && !instance.open) instance.showModal();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => start(async () => {
      const result = await find(query);
      if ("error" in result) { setError(result.error); return; }
      setError(null);
      setReplies(result.data);
      setTotal(result.meta.total);
    }), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query, find]);

  return <dialog ref={dialog} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <div className="saved-reply-head">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="icon-button" aria-label={t("Close")} onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
    </div>
    <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{label}</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={label} maxLength={100} autoFocus
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    <p className="muted saved-reply-count" role="status">{error ?? (pending && total === null ? t("Loading…") : total === null ? "" : `${total === 1 ? t("1 found") : t("{count} found", { count: total })}${total > replies.length ? `, ${t("showing the first {count}", { count: replies.length })}` : ""}`)}</p>
    <ul className="saved-reply-results" aria-busy={pending || undefined}>
      {replies.map((reply) => <li key={reply.id}>
        <div className="saved-reply-row">
          <button type="button" className="saved-reply-name" aria-expanded={preview === reply.id} onClick={() => setPreview(preview === reply.id ? null : reply.id)}>
            <strong>{reply.name}</strong><span>{reply.message.slice(0, 140)}{reply.message.length > 140 ? "…" : ""}</span>
          </button>
          <Button type="button" size="compact" variant="primary" onClick={() => onPick(reply)} aria-label={t("Insert “{name}”", { name: reply.name })}>{t("Insert")}</Button>
        </div>
        {preview === reply.id && <p className="saved-reply-preview">{t(reply.message)}</p>}
      </li>)}
    </ul>
    {!pending && total === 0 && <p className="muted">{none}</p>}
  </dialog>;
}
