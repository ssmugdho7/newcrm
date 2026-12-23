"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import { orderProjectStatuses, removeProjectStatus, saveProjectStatus } from "@/lib/project-actions";
import { projectPhases, type ProjectStatusOption } from "@/lib/project-list";

function StatusForm({ status }: { status?: ProjectStatusOption }) {
  const t = useT();
  const [values, setValues] = useState({ name: status?.name ?? "", color: status?.color ?? "#2563eb", phase: status?.phase ?? "in_progress" });
  const [state, action, busy] = useActionState(saveProjectStatus.bind(null, status?.id ?? null), {});
  const label = status ? t(status.name) : t("new status");
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [name]: event.target.value });
  return <form action={async (data) => { await action(data); if (!status) setValues({ ...values, name: "" }); }}>
    <label className="field">{t("Name")}<input name="name" required maxLength={80} value={values.name} onChange={set("name")} aria-label={t("Name for {label}", { label })} /></label>
    <label className="field">{t("Colour")}<input type="color" name="color" value={values.color} onChange={set("color")} aria-label={t("Colour for {label}", { label })} /></label>
    <label className="field">{t("Stands for")}<select name="phase" value={values.phase} onChange={set("phase")} aria-label={t("What {label} stands for", { label })}>{Object.entries(projectPhases).map(([value, name]) => <option key={value} value={value}>{t(name)}</option>)}</select></label>
    <Button type="submit" size="compact" variant={status ? "secondary" : "primary"} disabled={busy}>{status ? (busy ? t("Saving…") : t("Save")) : <><Plus size={14} aria-hidden="true" />{busy ? t("Adding…") : t("Add")}</>}</Button>
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
    {state.saved && <small className="visually-hidden" role="status">{t("Saved")}</small>}
  </form>;
}

/** The company's own project statuses, in the order they are offered. */
export function ProjectStatusList({ statuses }: { statuses: ProjectStatusOption[] }) {
  const t = useT();
  const [busy, start] = useTransition();
  const move = (index: number, by: number) => start(async () => {
    const ids = statuses.map(({ id }) => id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    await orderProjectStatuses(ids);
  });
  return <ul className="option-list">{statuses.map((status, index) => <li key={status.id}>
    <StatusForm status={status} />
    <span className="option-order"><Button type="button" size="compact" variant="ghost" disabled={busy || index === 0} aria-label={t("Move {name} up", { name: t(status.name) })} onClick={() => move(index, -1)}><ArrowUp size={14} aria-hidden="true" /></Button>
      <Button type="button" size="compact" variant="ghost" disabled={busy || index === statuses.length - 1} aria-label={t("Move {name} down", { name: t(status.name) })} onClick={() => move(index, 1)}><ArrowDown size={14} aria-hidden="true" /></Button>
      <DeleteDialog label={t("Remove")} title={t("Remove {name}?", { name: t(status.name) })} quiet description={t("Only a status no project uses can be removed.")} action={removeProjectStatus.bind(null, status.id)} /></span>
  </li>)}<li><StatusForm /></li></ul>;
}
