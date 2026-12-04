"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteExpense, saveExpense } from "@/lib/expense-actions";
import { expenseCategories, type Expense } from "@/lib/finance";
import { todayInNewYork } from "@/lib/sales";

type Options = { customers: { id: number; name: string }[]; projects: { id: number; name: string; customer_account_id: number }[] };

export function ExpenseForm({ expense, options }: { expense?: Expense; options: Options }) {
  const [state, action, pending] = useActionState(saveExpense.bind(null, expense?.id ?? null), {});
  const [values, setValues] = useState({
    category: expense?.category ?? "materials", title: expense?.title ?? "", vendor: expense?.vendor ?? "",
    amount: expense ? (expense.amount_cents / 100).toFixed(2) : "", spent_on: expense?.spent_on ?? todayInNewYork(),
    customer: expense?.customer ? String(expense.customer.id) : "", project: expense?.project ? String(expense.project.id) : "",
    billable: expense?.billable ?? false, notes: expense?.notes ?? "",
  });
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [name]: event.target.value });
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const projects = values.customer ? options.projects.filter((project) => String(project.customer_account_id) === values.customer) : options.projects;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">What was it for?<input name="title" required maxLength={160} value={values.title} onChange={set("title")} placeholder="Composite deck boards" />{error("title")}</label>
      <label className="field">Amount<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={12} value={values.amount} onChange={set("amount")} placeholder="0.00" /></span>{error("amount_cents")}</label>
      <label className="field">Category<select name="category" value={values.category} onChange={set("category")}>
        {Object.entries(expenseCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{error("category")}</label>
      <label className="field">Date<input type="date" name="spent_on" required value={values.spent_on} onChange={set("spent_on")} />{error("spent_on")}</label>
      <label className="field">Vendor<input name="vendor" maxLength={120} value={values.vendor} onChange={set("vendor")} placeholder="Where you paid" />{error("vendor")}</label>
    </div>
    <fieldset className="recurring-box">
      <legend>Link to a job (optional)</legend>
      <div className="form-grid">
        <label className="field">Customer<select name="customer" value={values.customer} onChange={(event) => setValues({ ...values, customer: event.target.value, project: "" })}>
          <option value="">No customer</option>{options.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select>{error("customer_account_id")}</label>
        <label className="field">Project<select name="project" value={values.project} onChange={set("project")}>
          <option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{error("project_id")}</label>
      </div>
      <label className="checkbox-row"><input type="checkbox" name="billable" checked={values.billable} onChange={(event) => setValues({ ...values, billable: event.target.checked })} /> Billable to the customer</label>
    </fieldset>
    <label className="field">Notes<textarea name="notes" rows={3} maxLength={3000} value={values.notes} onChange={set("notes")} /></label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions">
      {expense && <DeleteDialog label="Delete" title="Delete this expense?" description="It moves to Trash and drops out of reports. An administrator can restore it." action={deleteExpense.bind(null, expense.id)} quiet />}
      <Link className={buttonClass()} href="/admin/expenses">Cancel</Link>
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : expense ? "Save changes" : "Add expense"}</Button>
    </div>
  </form></Panel>;
}
