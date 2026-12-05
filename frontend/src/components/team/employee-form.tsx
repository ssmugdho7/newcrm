"use client";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Eye, Lock } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { revealSecret, saveEmployeeRecord } from "@/lib/team-actions";
import { employmentLabels, secretLabels, type EmployeeRecord, type SecretField } from "@/lib/team";

function SecretInput({ member, field, masked }: { member: number; field: SecretField; masked: string | null }) {
  const [shown, setShown] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const hint = `${field}-hint`;
  return <div className="field">
    <label htmlFor={field}>{secretLabels[field]}</label>
    <input id={field} name={field} autoComplete="off" inputMode={field === "bank_routing" ? "numeric" : undefined} maxLength={field === "bank_routing" ? 20 : 40}
      placeholder={masked ? "Leave blank to keep" : ""} aria-describedby={hint} />
    <small id={hint} className="field-hint secret-row">
      {masked ? <>On file: <span className="secret-value">{shown ?? masked}</span>
        {!shown && <button type="button" className="chip" disabled={busy} onClick={() => start(async () => {
          const result = await revealSecret(member, field);
          if (result.value) setShown(result.value); else setMessage(result.message ?? null);
        })}><Eye size={13} aria-hidden="true" />{busy ? "…" : "Show"}</button>}
        <label className="checkbox-row"><input type="checkbox" name={`clear_${field}`} /> Remove</label></> : "Nothing on file."}
    </small>
    {message && <small role="alert" className="field-error">{message}</small>}
  </div>;
}

export function EmployeeForm({ member, record }: { member: number; record: EmployeeRecord | null }) {
  const [state, action, pending] = useActionState(saveEmployeeRecord.bind(null, member, record?.revision ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <form action={action} className="form-stack">
    <Panel className="lead-form"><div className="form-stack">
      <h2>Employment and pay</h2>
      <div className="form-grid">
        <label className="field">Job title<input name="job_title" maxLength={120} defaultValue={record?.job_title ?? ""} placeholder="Lead carpenter" />{error("job_title")}</label>
        <label className="field">Type<select name="employment_type" defaultValue={record?.employment_type ?? "employee"}>
          {Object.entries(employmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field">Paid<select name="pay_type" defaultValue={record?.pay_type ?? "hourly"}><option value="hourly">By the hour</option><option value="salary">Salary (per year)</option></select></label>
        <label className="field">Rate<span className="money-input"><span aria-hidden="true">$</span><input name="pay_rate" inputMode="decimal" maxLength={12} defaultValue={record?.pay_rate_cents != null ? (record.pay_rate_cents / 100).toFixed(2) : ""} placeholder="0.00" /></span>{error("pay_rate_cents")}</label>
        <label className="field">Start date<input type="date" name="start_date" defaultValue={record?.start_date ?? ""} />{error("start_date")}</label>
        <label className="field">End date<input type="date" name="end_date" defaultValue={record?.end_date ?? ""} />{error("end_date")}</label>
        <label className="field">Phone<input type="tel" name="phone" maxLength={50} defaultValue={record?.phone ?? ""} /></label>
        <label className="field">Emergency contact<input name="emergency_contact" maxLength={200} defaultValue={record?.emergency_contact ?? ""} placeholder="Name and phone" /></label>
      </div>
      <label className="field">Notes<textarea name="notes" rows={3} maxLength={3000} defaultValue={record?.notes ?? ""} /></label>
    </div></Panel>
    <Panel className="lead-form"><div className="form-stack">
      <h2><Lock size={17} aria-hidden="true" /> Private details</h2>
      <p className="field-hint">Stored encrypted. Numbers show only their last four digits; showing a full number is recorded.</p>
      <label className="field">Home address<textarea name="address" rows={2} maxLength={500} defaultValue={record?.address ?? ""} autoComplete="off" /></label>
      <div className="form-grid">
        <SecretInput member={member} field="tax_id" masked={record?.tax_id ?? null} />
        <label className="field">Bank<input name="bank_name" maxLength={120} defaultValue={record?.bank_name ?? ""} autoComplete="off" /></label>
        <SecretInput member={member} field="bank_routing" masked={record?.bank_routing ?? null} />
        <SecretInput member={member} field="bank_account" masked={record?.bank_account ?? null} />
      </div>
      {error("tax_id")}{error("bank_routing")}{error("bank_account")}
      {record?.reveals.length ? <details><summary>Who viewed full numbers</summary><ul className="reveal-log">{record.reveals.map((reveal, index) =>
        <li key={index}>{reveal.by ?? "Former staff member"} viewed {secretLabels[reveal.field].toLowerCase()} · {reveal.at ? new Date(reveal.at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }) : ""}</li>)}</ul></details> : null}
    </div></Panel>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions"><Link className={buttonClass()} href="/admin/team">Back</Link><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save"}</Button></div>
  </form>;
}
