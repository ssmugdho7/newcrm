"use client";
import { useActionState, useState, useTransition } from "react";
import { Phone, PhoneIncoming, PhoneOutgoing, Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { logCall, removeCall } from "@/lib/follow-up-actions";
import { callOutcomes, type CallLog, type Subject } from "@/lib/follow-up";
import { timeAgo } from "@/lib/work";
import { useT } from "@/components/i18n-provider";

export function CallLogPanel({ subject, calls, phone, now }: { subject: Subject; calls: CallLog[]; phone?: string | null; now: number }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"outbound" | "inbound">("outbound");
  const [removal, setRemoval] = useState<string>();
  const [removing, start] = useTransition();
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof logCall>>, data: FormData) => {
    const result = await logCall(subject, previous, data);
    if (result.saved) setOpen(false);
    return result;
  }, {});
  return <Panel className="work-panel" aria-labelledby={`calls-${subject.type}`}>
    <header className="work-heading"><Phone size={17} aria-hidden="true" /><h2 id={`calls-${subject.type}`}>{t("Calls")}</h2>
      {calls.length > 0 && <span className="work-count">{calls.length}</span>}
      {!open && <Button type="button" size="compact" className="heading-action" onClick={() => setOpen(true)}><Plus size={14} aria-hidden="true" />{t("Log a call")}</Button>}</header>
    {open && <form action={action} className="follow-form">
      <fieldset className="segmented-choice"><legend>{t("Direction")}</legend>
        {(["outbound", "inbound"] as const).map((value) => <label key={value} className={direction === value ? "selected" : undefined}>
          <input type="radio" name="direction" value={value} checked={direction === value} onChange={() => setDirection(value)} />{value === "outbound" ? t("We called") : t("They called")}</label>)}
      </fieldset>
      <div className="form-grid">
        <label className="field">{t("Outcome")}<select name="outcome" defaultValue="answered">{Object.entries(callOutcomes).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <label className="field">{t("Minutes")}<input name="duration_minutes" type="number" min={0} max={600} inputMode="numeric" placeholder="5" /></label>
        <label className="field">{t("Number")}<input name="phone" maxLength={50} defaultValue={phone ?? ""} /></label>
        <label className="field">{t("When")}<input type="datetime-local" name="called_at" aria-describedby="call-when-hint" /><small id="call-when-hint" className="field-hint">{t("Leave empty for now")}</small></label>
      </div>
      <label className="field">{t("Notes")}<textarea name="notes" rows={3} maxLength={5000} placeholder={t("What was discussed, next steps…")} /></label>
      {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
      <div className="form-actions compact"><Button type="button" size="compact" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Save call")}</Button></div>
    </form>}
    {calls.length ? <ol className="call-list">{calls.map((call) => {
      const Icon = call.direction === "outbound" ? PhoneOutgoing : PhoneIncoming;
      return <li key={call.id} data-row="">
        <span className={`call-icon outcome-${call.outcome}`} aria-hidden="true"><Icon size={15} /></span>
        <div>
          <p className="call-meta"><strong>{call.direction === "outbound" ? t("Outgoing") : t("Incoming")} · {t(callOutcomes[call.outcome])}</strong>
            {call.duration_minutes ? <span>{t("{duration_minutes} min", { duration_minutes: call.duration_minutes })}</span> : null}
            <time dateTime={call.called_at}>{timeAgo(call.called_at, now, t)}</time></p>
          {call.has_recording && <audio className="call-recording" controls preload="none" src={`/phone-recording/${call.id}`} aria-label={call.outcome === "voicemail" ? t("Voicemail") : t("Call recording")} />}
          {call.notes && <p className="call-notes">{call.notes}</p>}
          <small>{call.disposition && <><strong>{call.disposition}</strong> · </>}{call.by?.name ?? (call.direction === "inbound" ? t("Business number") : t("Former staff"))}{call.phone && <> · {call.phone}</>}
            {call.can_delete && <> · <button type="button" className="text-button" disabled={removing} onClick={() => { if (window.confirm(t("Delete this call?"))) start(async () => setRemoval((await removeCall(subject, call.id)).message)); }}>{t("Delete")}</button></>}</small>
        </div>
      </li>;
    })}</ol> : !open && <p className="work-empty">{t("No calls logged yet.")}</p>}
    {removal && <p className="field-error" role="alert">{t(removal)}</p>}
  </Panel>;
}
