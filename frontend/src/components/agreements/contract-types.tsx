"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { deleteContractType, saveContractType } from "@/lib/agreement-actions";
import type { NamedRef } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

/** The "+" beside the type on the contract form: a name, and it is chosen at once. */
export function AddContractType({ onAdded }: { onAdded: (type: NamedRef) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <><Button type="button" className="add-beside" aria-label={t("New contract type")} title={t("New contract type")} onClick={() => setOpen(true)}><Plus size={16} aria-hidden="true" /></Button>
    {open && createPortal(<TypeDialog onClose={() => setOpen(false)} onAdded={onAdded} />, document.body)}</>;
}

function TypeDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (type: NamedRef) => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string>();
  const [busy, start] = useTransition();
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const save = () => name.trim() && start(async () => {
    const result = await saveContractType(null, name);
    if (result.type) { onAdded(result.type); dialog.current?.close(); } else setProblem(result.message);
  });
  return <dialog ref={dialog} className="delete-dialog panel" aria-labelledby={title} onClose={onClose}>
    <h2 id={title}>{t("New contract type")}</h2>
    <div className="form-stack">
      <label className="field">{t("Name")}<input value={name} maxLength={100} autoFocus placeholder={t("Kitchen remodeling")} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); save(); } }} /></label>
      {problem && <p className="notice error" role="alert">{t(problem)}</p>}
      <div className="form-actions"><Button type="button" onClick={() => dialog.current?.close()}>{t("Cancel")}</Button><Button type="button" variant="primary" disabled={busy || !name.trim()} onClick={save}>{busy ? t("Saving…") : t("Add type")}</Button></div>
    </div>
  </dialog>;
}

export function ContractTypeRow({ type, editable }: { type: NamedRef & { agreements_count: number }; editable: boolean }) {
  const t = useT();
  const [name, setName] = useState(type.name);
  const [state, setState] = useState<{ message?: string }>({});
  const [busy, start] = useTransition();
  const changed = name.trim() !== type.name && name.trim() !== "";
  return <li className="contract-type-row">
    <label className="field"><span className="visually-hidden">{t("Name")}</span><input value={name} maxLength={100} readOnly={!editable} onChange={(event) => setName(event.target.value)} /></label>
    <span className="muted">{type.agreements_count === 1 ? t("1 contract") : t("{count} contracts", { count: type.agreements_count })}</span>
    {editable && <span className="table-actions">{changed && <Button size="compact" variant="primary" disabled={busy} onClick={() => start(async () => setState(await saveContractType(type.id, name)))}>{busy ? t("Saving…") : t("Save")}</Button>}
      <DeleteDialog quiet label={t("Delete")} title={t("Delete “{name}”?", { name: type.name })} description={t("Its contracts stay, without a type.")} action={deleteContractType.bind(null, type.id)} /></span>}
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
  </li>;
}

export function NewContractType() {
  const t = useT();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string>();
  const [busy, start] = useTransition();
  return <form className="contract-type-row" onSubmit={(event) => { event.preventDefault(); start(async () => { const result = await saveContractType(null, name); setProblem(result.message); if (result.saved) setName(""); }); }}>
    <label className="field"><span className="visually-hidden">{t("New contract type")}</span><input name="name" value={name} required maxLength={100} placeholder={t("New contract type")} onChange={(event) => setName(event.target.value)} /></label>
    <Button variant="primary" disabled={busy}><Plus size={16} aria-hidden="true" />{busy ? t("Saving…") : t("Add type")}</Button>
    {problem && <small className="field-error" role="alert">{t(problem)}</small>}
  </form>;
}
