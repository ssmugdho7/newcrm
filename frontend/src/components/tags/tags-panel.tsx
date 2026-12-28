"use client";
import Link from "@/platform/link";
import { useState, useTransition, type FormEvent } from "react";
import { Pencil, Tag } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { saveRecordTags } from "@/lib/record-tag-actions";
import { MAX_TAGS, type TagRecord } from "@/lib/record-tags";
import { useT } from "@/components/i18n-provider";

const split = (text: string) => text.split(",").map((tag) => tag.trim()).filter(Boolean);

export function RecordTagsPanel({ type, id, tags: initial, editable, used, listPath }:
  { type: TagRecord; id: number; tags: string[]; editable: boolean; used: string[]; listPath: string }) {
  const t = useT();
  const [tags, setTags] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();
  const typed = split(text).map((tag) => tag.toLowerCase());
  const offer = used.filter((tag) => !typed.includes(tag.toLowerCase())).slice(0, 30);

  function open() {
    setText(tags.join(", "));
    setMessage(undefined);
    setSaved(false);
    setEditing(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = split(text);
    if (next.length > MAX_TAGS) return setMessage(t("Use at most {MAX_TAGS} tags.", { MAX_TAGS }));
    start(async () => {
      const result = await saveRecordTags(type, id, next);
      if (result.saved) {
        setTags(result.tags ?? next);
        setEditing(false);
        setSaved(true);
      } else setMessage(result.message);
    });
  }

  return <Panel className="work-panel record-tags no-print" aria-labelledby={`tags-${type}-${id}`}>
    <header className="work-heading"><Tag size={17} aria-hidden="true" /><h2 id={`tags-${type}-${id}`}>{t("Tags")}</h2>
      {editable && !editing && <Button type="button" size="compact" className="heading-action" onClick={open}><Pencil size={14} aria-hidden="true" />{t("Edit tags")}</Button>}</header>
    {saved && !editing && <p className="notice success" role="status">{t("Tags saved.")}</p>}
    {editing ? <form onSubmit={submit} className="follow-form">
      <label className="field">{t("Tags, separated by commas")}
        <input name="tags" value={text} onChange={(event) => setText(event.target.value)} maxLength={900} autoComplete="off"
          aria-describedby={`tags-hint-${id}`} aria-invalid={message ? true : undefined} /></label>
      <p className="field-hint" id={`tags-hint-${id}`}>{t("Up to {MAX_TAGS} tags, 40 characters each. Only staff see tags.", { MAX_TAGS })}</p>
      {offer.length > 0 && <div className="tag-suggestions" role="group" aria-label={t("Tags used before")}>
        <span className="muted">{t("Used before:")}</span>
        {offer.map((tag) => <button type="button" className="pill tag-pill" key={tag}
          onClick={() => setText((current) => [...split(current), tag].join(", "))}>+ {tag}</button>)}</div>}
      {message && <p className="field-error" role="alert">{t(message)}</p>}
      <div className="form-actions compact"><Button type="button" size="compact" onClick={() => setEditing(false)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" size="compact" disabled={busy}>{busy ? t("Saving…") : t("Save tags")}</Button></div>
    </form> : tags.length ? <ul className="tag-list">{tags.map((tag) => <li key={tag}>
      <Link className="pill tag-pill" href={`${listPath}?${new URLSearchParams({ tag })}`} title={t("Show everything tagged {tag}", { tag })}>{tag}</Link></li>)}</ul>
      : <p className="work-empty">{t("No tags yet.")}</p>}
  </Panel>;
}
