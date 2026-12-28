"use client";

import Link from "@/platform/link";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { Flag, Pencil, Plus, Receipt } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, buttonClass, Panel } from "@/components/ui";
import type { Agreement, ContractDocument, ContractDocuments, Milestone } from "@/lib/agreements";
import { deleteMilestone, linkDocument, saveMilestone, tickMilestone, type WorkState } from "@/lib/contract-work-actions";
import { formatDate } from "@/lib/crm";
import { formatDay, salesLabels, usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

/** The steps of a contract: when each is due, what is billed for it, and who finished it. */
export function Milestones({ agreement, milestones: saved, editable, today }: { agreement: Agreement; milestones: Milestone[]; editable: boolean; today: string }) {
  const t = useT();
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  // A tick shows at once; it goes back if saving fails.
  const [milestones, ticked] = useOptimistic(saved, (list, { id, done }: { id: number; done: boolean }) => list.map((item) => item.id === id ? { ...item, completed_at: done ? new Date().toISOString() : null, completed_by: null } : item));
  const done = milestones.filter(({ completed_at }) => completed_at).length;
  const invoice = (item: Milestone) => `/admin/sales/new?${new URLSearchParams({ kind: "invoice", customer: String(agreement.customer?.id ?? ""), agreement: String(agreement.id), milestone: String(item.id) })}`;
  return <Panel className="work-panel">
    <header className="work-heading"><Flag size={17} aria-hidden="true" /><h2>{t("Milestones")}</h2>
      {editable && open !== "new" && <Button type="button" size="compact" variant="primary" className="heading-action" onClick={() => setOpen("new")}><Plus size={15} aria-hidden="true" />{t("New milestone")}</Button>}</header>
    {open === "new" && <MilestoneForm agreement={agreement.id} close={() => setOpen(null)} />}
    {message && <p className="field-error" role="alert">{t(message)}</p>}
    {milestones.length > 0 && <div className="milestone-progress"><progress max={milestones.length} value={done} aria-label={t("Milestones done")} /><span>{t("{done} of {count} done", { done, count: milestones.length })}</span></div>}
    {milestones.length ? <ul className="milestone-list">{milestones.map((item) => open === item.id ? <li key={item.id}><MilestoneForm agreement={agreement.id} milestone={item} close={() => setOpen(null)} /></li>
      : <li key={item.id} className={item.completed_at ? "done" : undefined}>
        <label className="milestone-name"><input type="checkbox" checked={Boolean(item.completed_at)} disabled={!editable || busy} onChange={(event) => { const next = event.target.checked; start(async () => { ticked({ id: item.id, done: next }); setMessage((await tickMilestone(agreement.id, item.id, next)).message); }); }} /> <span>{item.name}</span></label>
        {item.amount_cents !== null && <strong className="milestone-amount">{usd(item.amount_cents)}</strong>}
        <small className="muted">{item.completed_at ? item.completed_by ? t("Done {date} by {name}", { date: formatDate(item.completed_at, t.locale), name: item.completed_by }) : t("Done {date}", { date: formatDate(item.completed_at, t.locale) })
          : item.due_on ? <span className={item.due_on < today ? "danger-text" : undefined}>{item.due_on < today ? t("Was due {date}", { date: formatDay(item.due_on, undefined, t.locale) }) : t("Due {date}", { date: formatDay(item.due_on, undefined, t.locale) })}</span> : t("No date")}</small>
        {item.notes && <p className="milestone-notes">{item.notes}</p>}
        {editable && <span className="milestone-tools">
          {agreement.customer && item.amount_cents ? <Link className={buttonClass({ size: "compact", variant: "ghost" })} href={invoice(item)}><Receipt size={14} aria-hidden="true" />{t("Create invoice")}<span className="visually-hidden"> {item.name}</span></Link> : null}
          <Button type="button" size="compact" variant="ghost" onClick={() => setOpen(item.id)}><Pencil size={14} aria-hidden="true" />{t("Edit")}<span className="visually-hidden"> {item.name}</span></Button>
          <DeleteDialog quiet label={t("Delete")} title={t("Delete “{name}”?", { name: item.name })} description={t("The milestone is removed for good. Invoices made from it stay.")} action={deleteMilestone.bind(null, agreement.id, item.id)} /></span>}
      </li>)}</ul> : open !== "new" && <p className="work-empty">{t("No milestones yet. Add the steps of this job, such as the deposit, the permit and the final inspection.")}</p>}
  </Panel>;
}

function MilestoneForm({ agreement, milestone, close }: { agreement: number; milestone?: Milestone; close: () => void }) {
  const t = useT();
  const [state, action, pending] = useActionState(async (previous: WorkState, data: FormData) => {
    const result = await saveMilestone(agreement, milestone?.id ?? null, previous, data);
    if (result.saved) close();
    return { ...result, typed: Object.fromEntries(["name", "due_on", "amount", "notes"].map((name) => [name, String(data.get(name) ?? "")])) };
  }, {} as WorkState & { typed?: Record<string, string> });
  const typed = state.typed;
  return <form action={action} className="follow-form">
    <label className="field">{t("Milestone")}<input name="name" required maxLength={180} autoFocus defaultValue={typed?.name ?? milestone?.name} placeholder={t("Permit approved")} /></label>
    <div className="form-grid">
      <label className="field">{t("Due date")}<input type="date" name="due_on" defaultValue={typed?.due_on ?? milestone?.due_on ?? ""} /></label>
      <label className="field">{t("Amount to bill (optional)")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" maxLength={14} placeholder="0.00" defaultValue={typed?.amount ?? (milestone?.amount_cents ? (milestone.amount_cents / 100).toFixed(2) : "")} /></span></label>
    </div>
    <label className="field">{t("Notes")}<textarea name="notes" rows={2} maxLength={3000} defaultValue={typed?.notes ?? milestone?.notes ?? ""} /></label>
    {state.message && <p className="field-error" role="alert">{t(state.message)}</p>}
    <div className="form-actions compact"><Button type="button" size="compact" onClick={close}>{t("Cancel")}</Button><Button variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : milestone ? t("Save changes") : t("Add milestone")}</Button></div>
  </form>;
}

/** What was billed for a contract, against its value. */
export function ContractInvoices({ agreement, documents, editable }: { agreement: Agreement; documents: ContractDocuments; editable: boolean }) {
  const t = useT();
  const { data, meta } = documents;
  const [choice, setChoice] = useState("");
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  const link = (id: number, linked: boolean) => start(async () => { const result = await linkDocument(agreement.id, id, linked); setMessage(result.message); if (result.saved) setChoice(""); });
  const label = (item: ContractDocument) => `${t(salesLabels[item.kind])} ${item.number}`;
  const create = (kind: "invoice" | "estimate") => `/admin/sales/new?${new URLSearchParams({ kind, customer: String(agreement.customer?.id ?? ""), agreement: String(agreement.id) })}`;
  return <Panel className="work-panel contract-invoices">
    <header className="work-heading"><Receipt size={17} aria-hidden="true" /><h2>{t("Invoices and estimates")}</h2>
      {editable && agreement.customer && <span className="heading-action heading-actions"><Link href={create("estimate")} className={buttonClass({ size: "compact" })}><Plus size={15} aria-hidden="true" />{t("New estimate")}</Link><Link href={create("invoice")} className={buttonClass({ size: "compact", variant: "primary" })}><Plus size={15} aria-hidden="true" />{t("New invoice")}</Link></span>}</header>
    <dl className="contract-billing">
      <div><dt>{t("Contract value")}</dt><dd>{usd(meta.value_cents)}</dd></div><div><dt>{t("Invoiced")}</dt><dd>{usd(meta.invoiced_cents)}</dd></div>
      <div><dt>{t("Paid")}</dt><dd>{usd(meta.paid_cents)}</dd></div><div><dt>{t("Left to invoice")}</dt><dd>{usd(meta.left_cents)}</dd></div>
    </dl>
    {data.length ? <ul className="contract-tasks">{data.map((item) => <li key={item.id}><Link href={`/admin/sales/${item.id}`}>{label(item)}</Link><span>{item.title}</span>
      <strong>{usd(item.total_cents)}</strong><small className="muted">{t(salesLabels[item.status])}{item.kind === "invoice" && item.status === "published" ? ` · ${t("Paid {amount}", { amount: usd(item.paid_cents) })}` : ""}</small>
      {editable && <Button type="button" size="compact" variant="ghost" disabled={busy} onClick={() => link(item.id, false)}>{t("Take off this contract")}<span className="visually-hidden"> {item.number}</span></Button>}</li>)}</ul>
      : <p className="work-empty">{t("Nothing billed for this contract yet.")}</p>}
    {editable && meta.others.length > 0 && <div className="link-document"><label className="field">{t("Add one this customer already has")}<select value={choice} onChange={(event) => setChoice(event.target.value)}><option value="">{t("Choose an invoice or estimate")}</option>
      {meta.others.map((item) => <option key={item.id} value={item.id}>{label(item)} · {item.title} · {usd(item.total_cents)}</option>)}</select></label>
      <Button type="button" disabled={!choice || busy} onClick={() => link(Number(choice), true)}>{t("Add to this contract")}</Button></div>}
    {message && <p className="field-error" role="alert">{t(message)}</p>}
  </Panel>;
}
