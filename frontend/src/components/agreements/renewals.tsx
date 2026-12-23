"use client";

import { useActionState, useState } from "react";
import { RefreshCw } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel } from "@/components/ui";
import { renewAgreement, undoRenewal, type AgreementState } from "@/lib/agreement-actions";
import type { Agreement, AgreementRenewal } from "@/lib/agreements";
import { formatDate } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

const shift = (day: string, days: number) => { const date = new Date(`${day}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
const between = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** New dates and value for the same contract, with what they were before. */
export function Renewals({ agreement, renewals, editable, today }: { agreement: Agreement; renewals: AgreementRenewal[]; editable: boolean; today: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const day = (value: string | null) => value ? formatDay(value, undefined, t.locale) : "—";
  // The next term starts when this one ends and is suggested to run as long.
  const starts = agreement.ends_on ?? today;
  const ends = agreement.starts_on && agreement.ends_on ? shift(starts, between(agreement.starts_on, agreement.ends_on)) : "";
  const [state, action, pending] = useActionState(async (previous: AgreementState, data: FormData) => {
    const result = await renewAgreement(agreement.id, agreement.revision ?? 1, previous, data);
    if (result.saved) setOpen(false);
    return { ...result, typed: Object.fromEntries(["starts_on", "ends_on", "value"].map((name) => [name, String(data.get(name) ?? "")])) };
  }, {} as AgreementState & { typed?: Record<string, string> });
  return <Panel className="work-panel">
    <header className="work-heading"><RefreshCw size={17} aria-hidden="true" /><h2>{t("Renewal history")}</h2>
      {editable && !open && agreement.status !== "void" && <Button type="button" size="compact" variant="primary" className="heading-action" onClick={() => setOpen(true)}>{t("Renew contract")}</Button>}</header>
    {open && <form action={action} className="follow-form"><div className="form-grid">
      <label className="field">{t("Start date")}<input type="date" name="starts_on" required defaultValue={state.typed?.starts_on ?? starts} /></label>
      <label className="field">{t("End date")}<input type="date" name="ends_on" defaultValue={state.typed?.ends_on ?? ends} /></label>
      <label className="field">{t("Contract value (USD)")}<input name="value" inputMode="decimal" maxLength={16} defaultValue={state.typed?.value ?? (agreement.value_cents / 100).toFixed(2)} /></label></div>
      {agreement.status === "accepted" && <><label className="checkbox-row"><input type="checkbox" name="keep_signature" /> {t("Keep the customer's signature")}</label>
        <p className="field-hint">{t("Otherwise the signature is cleared and the customer signs the renewed contract.")}</p></>}
      {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
      <div className="form-actions compact"><Button type="button" size="compact" onClick={() => setOpen(false)}>{t("Cancel")}</Button><Button variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Renew")}</Button></div>
    </form>}
    {renewals.length ? <ol className="renewal-list">{renewals.map((renewal, index) => <li key={renewal.id}>
      <p><strong>{renewal.by ? t("{name} renewed this contract", { name: renewal.by }) : t("This contract was renewed")}</strong> <time dateTime={renewal.created_at} className="muted">{formatDate(renewal.created_at, t.locale)}</time></p>
      <dl><div><dt>{t("Start date")}</dt><dd>{day(renewal.old_starts_on)} → {day(renewal.new_starts_on)}</dd></div><div><dt>{t("End date")}</dt><dd>{day(renewal.old_ends_on)} → {day(renewal.new_ends_on)}</dd></div>
        <div><dt>{t("Value")}</dt><dd>{usd(renewal.old_value_cents)} → {usd(renewal.new_value_cents)}</dd></div></dl>
      {editable && index === 0 && <DeleteDialog quiet label={t("Take back")} submitLabel={t("Take back")} title={t("Take back this renewal?")} description={t("The dates and the value return to what they were before. A signature that was cleared stays cleared.")} action={undoRenewal.bind(null, agreement.id, renewal.id)} />}
    </li>)}</ol> : !open && <p className="work-empty">{t("Not renewed yet.")}</p>}
  </Panel>;
}
