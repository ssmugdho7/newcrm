"use client";
import { useActionState, useState } from "react";
import { Button } from "./ui";
import { updateLeadStatus } from "@/lib/actions";
import { leadStatuses, type Lead } from "@/lib/crm";

export function LeadStatusForm({ lead }: { lead: Lead }) {
  const [state, action, pending] = useActionState(updateLeadStatus.bind(null, lead.id), {});
  const [status, setStatus] = useState(lead.status);
  const changed = status !== lead.status;
  return <form action={action} className="status-form">
    <select name="status" aria-label={`Status for ${lead.name}`} className={`pill pill-${status}`}
      value={status} onChange={(event) => setStatus(event.target.value as Lead["status"])} disabled={pending}>
      {Object.entries(leadStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    {changed && <Button size="compact" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>}
    {state.message && <small className="field-error" role="alert">{state.message}</small>}
    {state.saved && !changed && <small className="visually-hidden" role="status">Status saved</small>}
  </form>;
}
