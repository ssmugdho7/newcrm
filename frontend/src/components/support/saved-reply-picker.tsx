"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { MessageSquareText, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import { searchSavedReplies } from "@/lib/saved-reply-actions";
import type { SavedReply } from "@/lib/saved-replies";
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
    {open && createPortal(<PickerDialog onClose={() => setOpen(false)} onPick={(text) => { onInsert(text); setOpen(false); }} />, document.body)}
  </>;
}

function PickerDialog({ onClose, onPick }: { onClose: () => void; onPick: (text: string) => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [replies, setReplies] = useState<SavedReply[]>([]);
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
      const result = await searchSavedReplies(query);
      if ("error" in result) { setError(result.error); return; }
      setError(null);
      setReplies(result.data);
      setTotal(result.meta.total);
    }), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query]);

  return <dialog ref={dialog} className="saved-reply-dialog panel" aria-labelledby={titleId} onClose={onClose}>
    <div className="saved-reply-head">
      <h2 id={titleId}>{t("Insert a saved reply")}</h2>
      <button type="button" className="icon-button" aria-label={t("Close")} onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
    </div>
    <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search saved replies")}</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search saved replies")} maxLength={100} autoFocus
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    <p className="muted saved-reply-count" role="status">{error ?? (pending && total === null ? t("Loading…") : total === null ? "" : `${total} ${total === 1 ? t("reply") : t("replies")}${total > replies.length ? `, ${t("showing the first {count}", { count: replies.length })}` : ""}`)}</p>
    <ul className="saved-reply-results" aria-busy={pending || undefined}>
      {replies.map((reply) => <li key={reply.id}>
        <div className="saved-reply-row">
          <button type="button" className="saved-reply-name" aria-expanded={preview === reply.id} onClick={() => setPreview(preview === reply.id ? null : reply.id)}>
            <strong>{reply.name}</strong><span>{reply.message.slice(0, 140)}{reply.message.length > 140 ? "…" : ""}</span>
          </button>
          <Button type="button" size="compact" variant="primary" onClick={() => onPick(reply.message)} aria-label={t("Insert “{name}”", { name: reply.name })}>{t("Insert")}</Button>
        </div>
        {preview === reply.id && <p className="saved-reply-preview">{t(reply.message)}</p>}
      </li>)}
    </ul>
    {!pending && total === 0 && <p className="muted">{t("No saved reply matches. Try other words.")}</p>}
  </dialog>;
}
