"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui";
import { saveMilestone } from "@/lib/milestone-actions";
import { milestoneStatuses, type Milestone } from "@/lib/milestones";
import { useT } from "@/components/i18n-provider";

export function MilestoneForm({ project, milestone }: { project: number; milestone?: Milestone }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveMilestone.bind(null, project, milestone?.id ?? null), {});
  const id = useId();
  return <form className="form-stack" action={action}>
    <label className="field">{t("Milestone name")}<input name="name" required maxLength={180} defaultValue={milestone?.name} /></label>
    <div className="form-grid"><label className="field">{t("Start date (optional)")}<input name="starts_on" type="date" defaultValue={milestone?.starts_on ?? ""} /></label>
      <label className="field">{t("Target date")}<input name="due_on" type="date" defaultValue={milestone?.due_on ?? ""} /></label></div>
    <label className="field">{t("Description (optional, staff only)")}<textarea name="description" rows={2} maxLength={5000} defaultValue={milestone?.description ?? ""} /></label>
    <div className="field"><label htmlFor={id}>{t("Milestone status")}</label>
      <select id={id} name="status" defaultValue={milestone?.status ?? "planned"}>
        {Object.entries(milestoneStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
      </select>
    </div>
    <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={milestone?.client_visible ?? false} /> {t("Show in customer portal")}</label>
    {state.message && <div className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>
      {t(state.message)}
      {state.fields && <ul>{Object.values(state.fields).flat().map((message, index) => <li key={index}>{message}</li>)}</ul>}
    </div>}
    <div><Button type="submit" variant="primary" disabled={busy}>{busy ? t("Saving…") : milestone ? t("Update milestone") : t("Add milestone")}</Button></div>
  </form>;
}
