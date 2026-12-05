"use client";
import { useActionState, useState } from "react";
import { Button } from "./ui";
import { updateLeadStatus } from "@/lib/actions";
import type { Lead } from "@/lib/crm";
import { statusPill, type LeadCatalog } from "@/lib/leads";

export function LeadStatusForm({ lead, catalog }: { lead: Lead; catalog: LeadCatalog }) {
  const [state, action, pending] = useActionState(updateLeadStatus.bind(null, lead.id), {});
  const [status, setStatus] = useState(lead.status);
  const changed = status !== lead.status;
  return <form action={action} className="status-form">
    <select name="status" aria-label={`Status for ${lead.name}`} className={statusPill(catalog, status)}
      value={status} onChange={(event) => setStatus(event.target.value as Lead["status"])} disabled={pending}>
      {catalog.statuses.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}
    </select>
    {changed && <Button size="compact" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>}
    {state.message && <small className="field-error" role="alert">{state.message}</small>}
    {state.saved && !changed && <small className="visually-hidden" role="status">Status saved</small>}
  </form>;
}
