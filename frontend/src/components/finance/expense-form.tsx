"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteExpense, saveExpense } from "@/lib/expense-actions";
import { expenseCategories, paidWithTypes, type Expense, type PaidWith } from "@/lib/finance";
import { todayInNewYork } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Options = { customers: { id: number; name: string }[]; projects: { id: number; name: string; customer_account_id: number }[]; accounts: PaidWith[] };

export function ExpenseForm({ expense, options, customer, project }: { expense?: Expense; options: Options; /** Chosen when the page was opened from a customer. */ customer?: number; project?: { id: number; customer_account_id: number } }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveExpense.bind(null, expense?.id ?? null), {});
  const [values, setValues] = useState({
    category: expense?.category ?? "materials", title: expense?.title ?? "", vendor: expense?.vendor ?? "",
    amount: expense ? (expense.amount_cents / 100).toFixed(2) : "", spent_on: expense?.spent_on ?? todayInNewYork(),
    customer: expense?.customer ? String(expense.customer.id) : project ? String(project.customer_account_id) : customer ? String(customer) : "", project: expense?.project ? String(expense.project.id) : project ? String(project.id) : "",
    billable: expense?.billable ?? false, notes: expense?.notes ?? "", paid_with: String(expense?.paid_from?.id ?? ""),
  });
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [name]: event.target.value });
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const projects = values.customer ? options.projects.filter((project) => String(project.customer_account_id) === values.customer) : options.projects;
  const paid = expense?.paid_from, accounts = paid && !options.accounts.some(({ id }) => id === paid.id) ? [...options.accounts, paid] : options.accounts;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("What was it for?")}<input name="title" required maxLength={160} value={values.title} onChange={set("title")} placeholder={t("Composite deck boards")} />{error("title")}</label>
      <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={12} value={values.amount} onChange={set("amount")} placeholder="0.00" /></span>{error("amount_cents")}</label>
      <label className="field">{t("Category")}<select name="category" value={values.category} onChange={set("category")}>
        {Object.entries(expenseCategories).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>{error("category")}</label>
      <label className="field">{t("Date")}<input type="date" name="spent_on" required value={values.spent_on} onChange={set("spent_on")} />{error("spent_on")}</label>
      <label className="field">{t("Vendor")}<input name="vendor" maxLength={120} value={values.vendor} onChange={set("vendor")} placeholder={t("Where you paid")} />{error("vendor")}</label>
      <label className="field">{t("Paid with")}<select name="paid_with" value={values.paid_with} onChange={set("paid_with")}><option value="">{t("Usual account")}</option>
        {Object.entries(paidWithTypes).map(([type, label]) => { const group = accounts.filter((account) => account.type === type); return group.length > 0 && <optgroup key={type} label={t(label)}>{group.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</optgroup>; })}</select>
        <small className="field-hint">{t("Choose the company card, so it shows in the credit card report.")}</small>{error("paid_from_account_id")}</label>
    </div>
    <fieldset className="recurring-box">
      <legend>{t("Link to a job (optional)")}</legend>
      <div className="form-grid">
        <label className="field">{t("Customer")}<select name="customer" value={values.customer} onChange={(event) => setValues({ ...values, customer: event.target.value, project: "" })}>
          <option value="">{t("No customer")}</option>{options.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select>{error("customer_account_id")}</label>
        <label className="field">{t("Project")}<select name="project" value={values.project} onChange={set("project")}>
          <option value="">{t("No project")}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{error("project_id")}</label>
      </div>
      <label className="checkbox-row"><input type="checkbox" name="billable" checked={values.billable} onChange={(event) => setValues({ ...values, billable: event.target.checked })} /> {t("Billable to the customer")}</label>
    </fieldset>
    <label className="field">{t("Notes")}<textarea name="notes" rows={3} maxLength={3000} value={values.notes} onChange={set("notes")} /></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      {expense && <DeleteDialog label={t("Delete")} title={t("Delete this expense?")} description={t("It moves to Trash and drops out of reports. An administrator can restore it.")} action={deleteExpense.bind(null, expense.id)} quiet />}
      <Link className={buttonClass()} href="/admin/expenses">{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : expense ? t("Save changes") : t("Add expense")}</Button>
    </div>
  </form></Panel>;
}
