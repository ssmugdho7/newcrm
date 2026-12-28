"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import { removeNoteLabel, saveNoteColor, saveNoteLabel } from "@/lib/note-actions";
import type { NoteLabel } from "@/lib/notes";
import { ColorSelect } from "./note-parts";

/** The color new notes start with: one of the usual ones, or any other. */
export function DefaultColor({ color }: { color: string }) {
  const t = useT();
  const [custom, setCustom] = useState(false);
  const [state, action, busy] = useActionState(saveNoteColor, {});
  return <form action={action} className="form-stack" onReset={(event) => event.preventDefault()}>
    {custom ? <label className="field">{t("Color of a new note")}<input type="color" name="color" defaultValue={color.toLowerCase()} className="note-color-input" /></label>
      : <ColorSelect name="color" label={t("Color of a new note")} start={color} own={color} />}
    <label className="checkbox-row"><input type="checkbox" checked={custom} onChange={(event) => setCustom(event.target.checked)} /> {t("Choose another color")}</label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {state.saved && <p className="notice success" role="status">{t("Saved")}</p>}
    <div className="form-actions"><Button variant="primary" disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button></div>
  </form>;
}

function LabelForm({ kind, label }: { kind: "source" | "type"; label?: NoteLabel }) {
  const t = useT();
  const start = { name: label?.name ?? "", key: label?.key ?? "", color: label?.color ?? "#0077CC", active: label?.active ?? true };
  const [draft, setDraft] = useState(start);
  const [state, action, busy] = useActionState(async (previous: Awaited<ReturnType<typeof saveNoteLabel>>, data: FormData) => {
    const result = await saveNoteLabel(kind, label?.id ?? null, previous, data);
    if (result.saved && !label) setDraft({ name: "", key: "", color: "#0077CC", active: true });
    return result;
  }, {});
  const called = label ? t(label.name) : kind === "source" ? t("new source") : t("new type");
  return <form action={action} onReset={(event) => event.preventDefault()}>
    <label className="field">{t("Name")}<input name="name" required maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} aria-label={t("Name for {label}", { label: called })} /></label>
    {!label?.system && <label className="field">{t("Key (optional)")}<input name="key" maxLength={60} value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} aria-label={t("Key for {label}", { label: called })} /></label>}
    <label className="field note-label-color">{t("Color")}<input type="color" name="color" value={draft.color.toLowerCase()} onChange={(event) => setDraft({ ...draft, color: event.target.value })} aria-label={t("Color for {label}", { label: called })} /></label>
    {label && <label className="checkbox-row"><input type="checkbox" name="active" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> {t("On")}</label>}
    <Button type="submit" size="compact" variant={label ? "secondary" : "primary"} disabled={busy}>{label ? busy ? t("Saving…") : t("Save") : <><Plus size={14} aria-hidden="true" />{busy ? t("Adding…") : t("Add")}</>}</Button>
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
    {state.saved && <small className="visually-hidden" role="status">{t("Saved")}</small>}
  </form>;
}

/** The sources or types a note can have. Those that came with the module can be switched off, the company's own also removed. */
export function NoteLabels({ kind, labels }: { kind: "source" | "type"; labels: NoteLabel[] }) {
  const t = useT();
  return <ul className="option-list">{labels.map((label) => <li key={label.id}><LabelForm kind={kind} label={label} />
    {!label.system && <DeleteDialog label={t("Remove")} title={t("Remove {name}?", { name: label.name })} quiet description={t("Notes that have it keep it, but it can't be chosen any more.")} action={removeNoteLabel.bind(null, kind, label.id)} />}</li>)}
    <li><LabelForm kind={kind} /></li></ul>;
}
