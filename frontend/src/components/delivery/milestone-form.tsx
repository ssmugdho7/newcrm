"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui";
import { saveMilestone } from "@/lib/milestone-actions";
import { milestoneStatuses, type Milestone } from "@/lib/milestones";

export function MilestoneForm({ project, milestone }: { project: number; milestone?: Milestone }) {
  const [state, action, busy] = useActionState(saveMilestone.bind(null, project, milestone?.id ?? null), {});
  const id = useId();
  return <form className="form-stack" action={action}>
    <label className="field">Milestone name<input name="name" required maxLength={180} defaultValue={milestone?.name} /></label>
    <label className="field">Target date<input name="due_on" type="date" defaultValue={milestone?.due_on ?? ""} /></label>
    <div className="field"><label htmlFor={id}>Milestone status</label>
      <select id={id} name="status" defaultValue={milestone?.status ?? "planned"}>
        {Object.entries(milestoneStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <label className="staff-option"><input type="checkbox" name="client_visible" defaultChecked={milestone?.client_visible ?? false} /> Show in customer portal</label>
    {state.message && <div className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>
      {state.message}
      {state.fields && <ul>{Object.values(state.fields).flat().map((message, index) => <li key={index}>{message}</li>)}</ul>}
    </div>}
    <div><Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : milestone ? "Update milestone" : "Add milestone"}</Button></div>
  </form>;
}
