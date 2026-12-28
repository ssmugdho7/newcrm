"use client";

import { useRouter } from "@/platform/router";
import { useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Button, IconButton } from "@/components/ui";
import { relatedKinds, type RelatedKind } from "@/lib/delivery";
import { findRelated } from "@/lib/task-actions";
import type { RelatedChoice } from "@/lib/task-list";

/** The legacy "Related to": what a task is about, found by typing part of its name. A project opens the form for that project's tasks. */
export function RelatedPicker({ kinds, chosen: before }: { kinds: RelatedKind[]; chosen?: RelatedChoice | null }) {
  const t = useT();
  const router = useRouter();
  const [chosen, setChosen] = useState(before ?? null);
  const [kind, setKind] = useState<RelatedKind | "">("");
  const [words, setWords] = useState("");
  const [found, setFound] = useState<{ id: number; name: string }[] | null>(null);
  const [busy, search] = useTransition();
  const look = (of: RelatedKind | "", text: string) => { if (of) search(async () => setFound(await findRelated(of, text))); };
  const choose = (row: { id: number; name: string }) => {
    if (kind === "project") { router.push(`/admin/tasks/new?project=${row.id}`); return; }
    if (kind) setChosen({ kind, ...row });
    setKind(""); setWords(""); setFound(null);
  };
  return <fieldset className="related-picker"><legend>{t("Related to (optional)")}</legend>
    {/* Left alone, what the task is about stays as it was, also when this person can't open that record. */}
    {(chosen?.id !== before?.id || chosen?.kind !== before?.kind) && <input type="hidden" name="related_shown" value="1" />}
    {chosen ? <><input type="hidden" name={relatedKinds[chosen.kind].field} value={chosen.id} /><p className="related-chosen"><span><span className="muted">{t(relatedKinds[chosen.kind].label)}: </span><strong>{chosen.name}</strong></span>
      <IconButton type="button" aria-label={t("Remove {name}", { name: chosen.name })} onClick={() => setChosen(null)}><X size={15} aria-hidden="true" /></IconButton></p></>
      : <><div className="form-grid"><label className="field">{t("What it is about")}<select value={kind} onChange={(event) => { const next = event.target.value as RelatedKind | ""; setKind(next); setFound(null); look(next, words); }}><option value="">{t("Nothing in particular")}</option>{kinds.map((key) => <option key={key} value={key}>{t(relatedKinds[key].label)}</option>)}</select></label>
        {kind && <label className="field">{t("Search by name or number")}<span className="related-search"><input type="search" value={words} maxLength={100} onChange={(event) => setWords(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); look(kind, words); } }} />
          <Button type="button" disabled={busy} onClick={() => look(kind, words)}><Search size={15} aria-hidden="true" />{busy ? t("Searching…") : t("Search")}</Button></span></label>}</div>
        {kind && found && (found.length ? <ul className="related-found">{found.map((row) => <li key={row.id}><button type="button" onClick={() => choose(row)}>{row.name}</button></li>)}</ul> : <p className="field-hint" role="status">{t("Nothing found. Try another word.")}</p>)}</>}
  </fieldset>;
}
