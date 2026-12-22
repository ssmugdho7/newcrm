"use client";
import { useActionState, useState } from "react";
import { Button } from "./ui";
import { updateLeadStatus } from "@/lib/actions";
import type { Lead } from "@/lib/crm";
import { statusPill, type LeadCatalog } from "@/lib/leads";
import { useT } from "@/components/i18n-provider";

export function LeadStatusForm({ lead, catalog }: { lead: Lead; catalog: LeadCatalog }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateLeadStatus.bind(null, lead.id), {});
  const [status, setStatus] = useState(lead.status);
  const changed = status !== lead.status;
  return <form action={action} className="status-form">
    <select name="status" aria-label={t("Status for {name}", { name: lead.name })} className={statusPill(catalog, status)}
      value={status} onChange={(event) => setStatus(event.target.value as Lead["status"])} disabled={pending}>
      {catalog.statuses.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}
    </select>
    {changed && <Button size="compact" type="submit" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button>}
    {state.message && <small className="field-error" role="alert">{t(state.message)}</small>}
    {state.saved && !changed && <small className="visually-hidden" role="status">{t("Status saved")}</small>}
  </form>;
}
