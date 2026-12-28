"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { deleteContractType, saveContractType } from "@/lib/agreement-actions";
import type { NamedRef } from "@/lib/agreements";
import { useT } from "@/components/i18n-provider";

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
