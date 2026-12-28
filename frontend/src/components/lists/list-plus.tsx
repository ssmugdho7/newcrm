"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Plus } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import { useMay } from "@/components/viewer-context";
import { readList, saveInList } from "@/lib/managed-list-actions";
import { managedLists, type ListEntry, type ListName } from "@/lib/managed-lists";
import { projectPhases } from "@/lib/project-list";

type Props = {
  list: ListName;
  /** A new name. The field takes it at once. */
  onAdded: (entry: ListEntry) => void;
  /** A name that reads differently from now on. */
  onRenamed: (entry: ListEntry) => void;
  /** Words beside the "+", where there is room for them. */
  text?: string;
};

/** The "+" beside a field whose choices the company keeps itself: adds one or changes the names, without leaving the form. */
export function ListPlus({ list, text, onAdded, onRenamed }: Props) {
  const t = useT();
  const { label, may } = managedLists[list];
  const allowed = useMay(may);
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return <><Button type="button" className={text ? undefined : "add-beside"} size={text ? "compact" : undefined} aria-label={text ? undefined : t(label)} title={t(label)} onClick={() => setOpen(true)}><Plus size={16} aria-hidden="true" />{text}</Button>
    {open && createPortal(<ListWindow list={list} onAdded={onAdded} onRenamed={onRenamed} onClose={() => setOpen(false)} />, document.body)}</>;
}

/** To React the window is part of the form it was opened from. What happens in it is none of that form's business. */
const keep = (event: SyntheticEvent) => event.stopPropagation();

function ListWindow({ list, onAdded, onRenamed, onClose }: Omit<Props, "text"> & { onClose: () => void }) {
  const t = useT();
  const { title, heading, max, page, coloured, phased } = managedLists[list];
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [name, setName] = useState("");
  const [entries, setEntries] = useState<ListEntry[]>();
  const [problem, setProblem] = useState<string>();
  const [busy, start] = useTransition();
  useEffect(() => {
    let gone = false;
    if (!dialog.current?.open) dialog.current?.showModal();
    void readList(list).then((result) => {
      if (gone) return;
      setEntries(result.entries ?? []);
      if (result.message) setProblem(result.message);
    });
    return () => { gone = true; };
  }, [list]);

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    const data = new FormData(event.currentTarget);
    start(async () => {
      const { entry, message } = await saveInList(list, null, name, { color: String(data.get("color") ?? ""), phase: String(data.get("phase") ?? "") });
      if (!entry) { setProblem(message); return; }
      onAdded(entry);
      dialog.current?.close();
    });
  };

  return <dialog ref={dialog} className="send-dialog panel list-window" aria-labelledby={`${id}-title`} onChange={keep} onInput={keep} onKeyDown={keep} onSubmit={keep} onReset={keep}
    onClose={(event) => { keep(event); onClose(); }} onCancel={(event) => { keep(event); if (busy) event.preventDefault(); }}>
    <h2 id={`${id}-title`}>{t(title)}</h2>
    <form className="list-new" onSubmit={add}>
      <label className="field">{t(heading)}<input name="name" required maxLength={max} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} aria-describedby={problem ? `${id}-problem` : undefined} /></label>
      {coloured && <label className="field list-colour">{t("Colour")}<input type="color" name="color" defaultValue="#2563eb" /></label>}
      {phased && <label className="field">{t("Stands for")}<select name="phase" defaultValue="in_progress">{Object.entries(projectPhases).map(([value, phase]) => <option key={value} value={value}>{t(phase)}</option>)}</select></label>}
      <Button variant="primary" disabled={busy || !name.trim()}><Plus size={16} aria-hidden="true" />{busy ? t("Adding…") : t("Add")}</Button>
    </form>
    {problem && <p className="notice error" role="alert" id={`${id}-problem`}>{t(problem)}</p>}
    <h3 id={`${id}-names`}>{t("Change a name")}</h3>
    {entries === undefined ? <p className="muted" role="status">{t("Loading…")}</p> : entries.length ? <ul className="list-names" aria-labelledby={`${id}-names`}>
      {entries.map((entry) => <NameRow key={entry.id} list={list} entry={entry} onRenamed={onRenamed} />)}</ul> : !problem && <p className="muted">{t("Nothing in this list yet.")}</p>}
    <div className="form-actions"><a className="button ghost" href={page} target="_blank" rel="noopener"><ExternalLink size={15} aria-hidden="true" />{t("Open the whole list")}<span className="visually-hidden"> {t("(opens in a new tab)")}</span></a>
      <Button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t("Close")}</Button></div>
  </dialog>;
}

function NameRow({ list, entry, onRenamed }: { list: ListName; entry: ListEntry; onRenamed: (entry: ListEntry) => void }) {
  const t = useT();
  const [current, setCurrent] = useState(entry.name);
  const [name, setName] = useState(entry.name);
  const [state, setState] = useState<{ saved?: boolean; message?: string }>({});
  const [busy, start] = useTransition();
  const changed = name.trim() !== "" && name.trim() !== current;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!changed || busy) return;
    start(async () => {
      const result = await saveInList(list, entry.id, name);
      setState({ saved: Boolean(result.entry), message: result.message });
      if (!result.entry) return;
      setCurrent(result.entry.name);
      setName(result.entry.name);
      onRenamed(result.entry);
    });
  };
  return <li><form onSubmit={save}>
    <input value={name} required maxLength={managedLists[list].max} autoComplete="off" aria-label={t("Name for {label}", { label: current })} onChange={(event) => { setName(event.target.value); setState({}); }} />
    {changed && <Button size="compact" variant="primary" disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button>}
    {state.saved && <small className="list-saved" role="status">{t("Saved")}</small>}
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
  </form></li>;
}
