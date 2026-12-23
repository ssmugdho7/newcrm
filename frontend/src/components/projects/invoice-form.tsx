"use client";

import { useActionState, useState } from "react";
import { ReceiptText } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import { invoiceProject } from "@/lib/project-actions";
import type { ProjectBillables } from "@/lib/project-list";
import { formatDay, usd } from "@/lib/sales";
import { formatMinutes } from "@/lib/work";

const hourLines = { single: ["One line", "All hours together under the project's name."], tasks: ["A line per task", "Each task with its hours."], times: ["A line per timesheet", "Every time somebody worked, with the day."] } as const;

/** What to put on the project's next invoice: an amount of the price, or its hours, and its billable expenses. */
export function ProjectInvoiceForm({ project, billables }: { project: number; billables: ProjectBillables }) {
  const t = useT();
  const { left_cents: left, tasks, expenses } = billables;
  const [state, action, busy] = useActionState(invoiceProject.bind(null, project), {});
  const [lines, setLines] = useState<string>(billables.billing_type === "fixed" || !tasks.length ? "amount" : "tasks");
  const [amount, setAmount] = useState(left ? (left / 100).toFixed(2) : "");
  const hours = lines in hourLines;
  const option = (value: string, label: string, hint: string) => <label key={value} className="staff-option choice-option"><input type="radio" name="lines" value={value} checked={lines === value} onChange={() => setLines(value)} /> <span>{label}<small className="muted">{hint}</small></span></label>;
  return <form className="form-stack" action={action} onReset={(event) => event.preventDefault()}>
    <fieldset className="staff-picker"><legend>{t("What to invoice")}</legend>
      {option("amount", t("An amount of the project's price"), left === null ? t("The project has no price yet, so type the amount.") : t("{amount} is left to invoice.", { amount: usd(left) }))}
      {tasks.length > 0 && Object.entries(hourLines).map(([value, [label, hint]]) => option(value, `${t("Logged hours")}: ${t(label).toLowerCase()}`, t(hint)))}
      {expenses.length > 0 && option("none", t("Only expenses"), t("Nothing but the expenses chosen below."))}
    </fieldset>
    {lines === "amount" && <label className="field">{t("Amount")}<input name="amount" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="12500.00" /></label>}
    {hours && <fieldset className="staff-picker"><legend>{t("Hours that aren't on an invoice yet")}</legend>
      {tasks.map((task) => <label key={task.id} className="staff-option"><input type="checkbox" name="task_ids" value={task.id} defaultChecked /> <span>{task.name} <small className="muted">{formatMinutes(task.minutes)}{task.rate_cents === null ? `, ${t("no hourly rate: the line starts at $0")}` : ` × ${usd(task.rate_cents)}`}</small></span></label>)}</fieldset>}
    {expenses.length > 0 && <fieldset className="staff-picker"><legend>{t("Billable expenses that aren't on an invoice yet")}</legend>
      {expenses.map((expense) => <label key={expense.id} className="staff-option"><input type="checkbox" name="expense_ids" value={expense.id} defaultChecked={lines === "none"} /> <span>{expense.title} <small className="muted">{usd(expense.amount_cents)}, {formatDay(expense.spent_on, undefined, t.locale)}</small></span></label>)}</fieldset>}
    <p className="field-hint">{t("This starts a draft. You can change every line before it goes out. The hours and expenses on it won't be offered again unless the draft is deleted.")}</p>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={busy}><ReceiptText size={16} aria-hidden="true" />{busy ? t("Creating…") : t("Create draft invoice")}</Button></div>
  </form>;
}
