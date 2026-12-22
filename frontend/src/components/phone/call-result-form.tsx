"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { saveCallResult, type PhoneState } from "@/lib/phone-actions";
import { useT } from "@/components/i18n-provider";

/** After a call: what came of it and notes. */
export function CallResultForm({ callId, disposition, notes, dispositions }: { callId: number; disposition: string | null; notes: string | null; dispositions: string[] }) {
  const t = useT();
  const [state, action, pending] = useActionState<PhoneState, FormData>(saveCallResult.bind(null, callId), {});
  const options = disposition && !dispositions.includes(disposition) ? [disposition, ...dispositions] : dispositions;
  return <form action={action} className="call-result-form">
    <label className="field">{t("Result")}<select name="disposition" defaultValue={disposition ?? ""}><option value="">{t("Not set")}</option>
      {options.map((option) => <option key={option} value={option}>{t(option)}</option>)}</select></label>
    <label className="field">{t("Notes")}<textarea name="notes" rows={2} maxLength={5000} defaultValue={notes ?? ""} /></label>
    <div className="form-actions compact"><Button type="submit" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button>
      {state.message && <small className={state.saved ? "field-hint" : "field-error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</small>}</div>
  </form>;
}
