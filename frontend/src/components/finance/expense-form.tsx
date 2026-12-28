"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { FileField } from "@/components/file-field";
import { ManagedField } from "@/components/lists/managed-field";
import { useUploadTypes } from "@/components/upload-types-context";
import { Button, Panel, buttonClass } from "@/components/ui";
import { repeatUnits } from "@/lib/delivery";
import { saveExpense } from "@/lib/expense-actions";
import { expenseMethods, paidWithTypes, type Expense, type ExpenseCategory, type PaidWith } from "@/lib/finance";
import { listChoices } from "@/lib/managed-lists";
import { parseCents, taxLabel, todayInNewYork, usd, type LineTax } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

export type ExpenseOptions = { customers: { id: number; name: string }[]; projects: { id: number; name: string; customer_account_id: number }[]; accounts: PaidWith[]; categories: ExpenseCategory[]; taxes: LineTax[] };
type Props = { expense?: Expense; options: ExpenseOptions; /** Start a new one with what this one says. */ copy?: Expense; /** Chosen when the page was opened from a customer. */ customer?: number; project?: { id: number; customer_account_id: number } };
const taxValue = (tax: LineTax) => `${tax.name}|${tax.rate_milli}`;

export function ExpenseForm({ expense, options, copy, customer, project }: Props) {
  const t = useT();
  const types = useUploadTypes();
  const [state, action, pending] = useActionState(saveExpense.bind(null, expense?.id ?? null), {});
  const from = expense ?? copy;
  const [values, setValues] = useState({
    category: from?.category ?? options.categories[0]?.key ?? "", title: from?.title ?? "", vendor: from?.vendor ?? "",
    amount: from ? (from.amount_cents / 100).toFixed(2) : "", spent_on: expense?.spent_on ?? todayInNewYork(),
    customer: from?.customer ? String(from.customer.id) : project ? String(project.customer_account_id) : customer ? String(customer) : "", project: from?.project ? String(from.project.id) : project ? String(project.id) : "",
    billable: from?.billable ?? false, notes: from?.notes ?? "", paid_with: String(from?.paid_from?.id ?? ""), payment_method: from?.payment_method ?? "", reference: expense?.reference ?? "",
    tax1: from?.taxes[0] ? taxValue(from.taxes[0]) : "", tax2: from?.taxes[1] ? taxValue(from.taxes[1]) : "", tax_included: "yes",
    repeat_every: String(expense?.repeat?.every ?? ""), repeat_unit: expense?.repeat?.unit ?? "month", repeat_cycles: String(expense?.repeat?.cycles ?? ""), repeat_invoice: expense?.repeat?.invoice ?? false,
  });
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [name]: event.target.value });
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const projects = values.customer ? options.projects.filter((project) => String(project.customer_account_id) === values.customer) : options.projects;
  const paid = from?.paid_from, accounts = paid && !options.accounts.some(({ id }) => id === paid.id) ? [...options.accounts, paid] : options.accounts;
  // Rates that were changed or put away since stay on the expenses that have them.
  const taxes = [...options.taxes, ...(from?.taxes ?? []).filter((tax) => !options.taxes.some((other) => taxValue(other) === taxValue(tax)))];
  const cents = parseCents(values.amount) ?? 0, rate = [values.tax1, values.tax2].reduce((sum, value) => sum + Number(value.split("|")[1] ?? 0), 0);
  const tax = values.tax_included === "yes" ? cents - Math.round(cents * 100000 / (100000 + rate)) : Math.round(cents * rate / 100000);
  const total = values.tax_included === "yes" ? cents : cents + tax;
  const taxSelect = (name: "tax1" | "tax2", label: string) => <label className="field">{label}<select name="tax" value={values[name]} onChange={set(name)}><option value="">{t("No tax")}</option>{taxes.map((tax) => <option key={taxValue(tax)} value={taxValue(tax)}>{taxLabel(tax)}</option>)}</select></label>;
  return <form action={action} className="form-stack expense-form" onReset={(event) => event.preventDefault()}>
    <Panel className="lead-form form-stack">
      {!expense && <FileField name="receipts" multiple maxFiles={5} maxTotalBytes={10 * 1024 * 1024} label={t("Receipt")} accept={types.accept} hint={types.hint} maxBytes={types.maxBytes} />}
      <div className="form-grid">
        <label className="field">{t("What was it for?")}<input name="title" required maxLength={160} value={values.title} onChange={set("title")} placeholder={t("Composite deck boards")} />{error("title")}</label>
        <ManagedField list="expense-categories" label={t("Category")} name="category" required options={listChoices(options.categories, t)} value={values.category} onChange={(category) => setValues((now) => ({ ...now, category }))}>{error("category")}</ManagedField>
        <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={12} value={values.amount} onChange={set("amount")} placeholder="0.00" /></span>{error("amount_cents")}</label>
        <label className="field">{t("Date")}<input type="date" name="spent_on" required value={values.spent_on} onChange={set("spent_on")} />{error("spent_on")}</label>
        <label className="field">{t("Vendor")}<input name="vendor" maxLength={120} value={values.vendor} onChange={set("vendor")} placeholder={t("Where you paid")} />{error("vendor")}</label>
      </div>
      <label className="field">{t("Notes")}<textarea name="notes" rows={3} maxLength={3000} value={values.notes} onChange={set("notes")} /></label>
      <fieldset className="recurring-box">
        <legend>{t("Link to a job (optional)")}</legend>
        <div className="form-grid">
          <label className="field">{t("Customer")}<select name="customer" value={values.customer} onChange={(event) => setValues({ ...values, customer: event.target.value, project: "" })}>
            <option value="">{t("No customer")}</option>{options.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select>{error("customer_account_id")}</label>
          <label className="field">{t("Project")}<select name="project" value={values.project} onChange={set("project")}>
            <option value="">{t("No project")}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{error("project_id")}</label>
        </div>
        <label className="checkbox-row"><input type="checkbox" name="billable" checked={values.billable} onChange={(event) => setValues({ ...values, billable: event.target.checked })} /> {t("Billable to the customer")}</label>{error("billable")}
      </fieldset>
    </Panel>
    <Panel className="lead-form form-stack">
      <h2>{t("More options")}</h2>
      <div className="form-grid">
        <label className="field">{t("Payment method")}<select name="payment_method" value={values.payment_method} onChange={set("payment_method")}><option value="">{t("Not said")}</option>{Object.entries(expenseMethods).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select>{error("payment_method")}</label>
        <label className="field">{t("Paid with")}<select name="paid_with" value={values.paid_with} onChange={set("paid_with")}><option value="">{t("Usual account")}</option>
          {Object.entries(paidWithTypes).map(([type, label]) => { const group = accounts.filter((account) => account.type === type); return group.length > 0 && <optgroup key={type} label={t(label)}>{group.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</optgroup>; })}</select>
          <small className="field-hint">{t("Choose the company card, so it shows in the credit card report.")}</small>{error("paid_from_account_id")}</label>
        <label className="field">{t("Reference #")}<input name="reference" maxLength={100} value={values.reference} onChange={set("reference")} />{error("reference")}</label>
      </div>
      {taxes.length > 0 && <fieldset className="recurring-box"><legend>{t("Tax (optional)")}</legend>
        <div className="form-grid">{taxSelect("tax1", t("Tax 1"))}{taxSelect("tax2", t("Tax 2"))}
          <label className="field">{t("The amount above")}<select name="tax_included" value={values.tax_included} onChange={set("tax_included")}><option value="yes">{t("already has the tax in it")}</option><option value="no">{t("is before tax")}</option></select></label></div>
        {rate > 0 && cents > 0 && <p className="field-hint" role="status">{t("Total {total}, of which {tax} is tax.", { total: usd(total), tax: usd(tax) })}</p>}
      </fieldset>}
      <fieldset className="recurring-box"><legend>{t("Repeat (optional)")}</legend>
        <p className="muted">{t("For costs that come back, such as rent or a subscription. A copy is added by itself each time.")}</p>
        <div className="form-grid">
          <label className="field">{t("Every")}<input name="repeat_every" type="number" inputMode="numeric" min={1} max={365} value={values.repeat_every} onChange={set("repeat_every")} placeholder={t("Doesn't repeat")} /></label>
          <label className="field">{t("Unit")}<select name="repeat_unit" value={values.repeat_unit} onChange={set("repeat_unit")}>{repeatUnits.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          <label className="field">{t("Stop after (copies)")}<input name="repeat_cycles" type="number" inputMode="numeric" min={1} max={500} value={values.repeat_cycles} onChange={set("repeat_cycles")} placeholder={t("Never")} /></label>
        </div>
        {values.repeat_every && values.billable && <label className="checkbox-row"><input type="checkbox" name="repeat_invoice" checked={values.repeat_invoice} onChange={(event) => setValues({ ...values, repeat_invoice: event.target.checked })} /> {t("Start a draft invoice for the customer each time")}</label>}{error("repeat_invoice")}
      </fieldset>
    </Panel>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      <Link className={buttonClass()} href={expense ? `/admin/expenses/${expense.id}` : "/admin/expenses"}>{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : expense ? t("Save changes") : t("Add expense")}</Button>
    </div>
  </form>;
}
