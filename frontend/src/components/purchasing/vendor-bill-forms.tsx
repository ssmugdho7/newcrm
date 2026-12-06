"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Ban, Receipt, RotateCcw, Wallet } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changeVendorBill, deleteBillPayment, payVendorBill, saveVendorBill, type BillState } from "@/lib/vendor-bill-actions";
import { vendorTypeLabels } from "@/lib/purchasing";
import { formatDay, todayInNewYork, usd } from "@/lib/sales";
import { paymentMethodLabels, type BillOptions, type VendorBill } from "@/lib/vendor-bills";

const money = (cents: number | undefined) => cents ? (cents / 100).toFixed(2) : "";

function Notice({ state }: { state: BillState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

/** A bill as the vendor sent it. Picking an order fills in its vendor, project, title and total. */
export function BillForm({ bill, options, preset }: { bill?: VendorBill; options: BillOptions; preset?: { vendor?: number | null; order?: number | null } }) {
  const [state, action, pending] = useActionState(saveVendorBill.bind(null, bill?.id ?? null, bill?.revision ?? null), {});
  const presetOrder = options.orders.find((order) => order.id === (bill?.order?.id ?? preset?.order));
  const [vendor, setVendor] = useState<string>(String(bill?.vendor?.id ?? presetOrder?.vendor_id ?? preset?.vendor ?? ""));
  const [orderId, setOrderId] = useState<string>(String(presetOrder?.id ?? ""));
  const [project, setProject] = useState<string>(String(bill?.project?.id ?? presetOrder?.project_id ?? ""));
  const [title, setTitle] = useState(bill?.title ?? presetOrder?.title ?? "");
  const [amount, setAmount] = useState(money(bill?.amount_cents ?? presetOrder?.total_cents));
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const vendors = bill?.vendor && !options.vendors.some((entry) => entry.id === bill.vendor!.id) ? [bill.vendor, ...options.vendors] : options.vendors;
  const orders = options.orders.filter((order) => String(order.vendor_id) === vendor);
  const pickOrder = (value: string) => {
    setOrderId(value);
    const order = options.orders.find((entry) => String(entry.id) === value);
    if (!order) return;
    if (order.project_id) setProject(String(order.project_id));
    if (!title) setTitle(order.title);
    if (!amount) setAmount(money(order.total_cents));
  };
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Subcontractor or supplier<select name="vendor_id" required value={vendor} onChange={(event) => { setVendor(event.target.value); setOrderId(""); }}>
        <option value="" disabled>Choose…</option>
        {vendors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({vendorTypeLabels[entry.type]})</option>)}</select>{error("vendor_id")}</label>
      <label className="field">Their bill number (optional)<input name="number" maxLength={60} defaultValue={bill?.number ?? ""} />{error("number")}</label>
    </div>
    <div className="form-grid">
      <label className="field">For purchase order (optional)<select name="purchase_order_id" value={orderId} onChange={(event) => pickOrder(event.target.value)} disabled={!orders.length}>
        <option value="">{orders.length ? "No order" : "No orders for this vendor"}</option>
        {orders.map((order) => <option key={order.id} value={order.id}>{order.number} · {order.title}</option>)}</select>{error("purchase_order_id")}</label>
      <label className="field">Project<select name="project_id" value={project} onChange={(event) => setProject(event.target.value)}>
        <option value="">No project</option>{options.projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>{error("project_id")}</label>
    </div>
    <label className="field">What is it for?<input name="title" required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Roof labor, phase 1" />{error("title")}</label>
    <div className="form-grid">
      <label className="field">Amount<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={14} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></span>{error("amount_cents")}</label>
      <label className="field">Bill date<input type="date" name="billed_on" required defaultValue={bill?.billed_on ?? todayInNewYork()} />{error("billed_on")}</label>
      <label className="field">Due date (optional)<input type="date" name="due_on" defaultValue={bill?.due_on ?? ""} />{error("due_on")}</label>
    </div>
    <label className="field">Notes<textarea name="notes" rows={3} maxLength={3000} defaultValue={bill?.notes ?? ""} /></label>
    <Notice state={state} />
    <div className="form-actions">
      {!bill && <Link className={buttonClass()} href="/admin/vendor-bills">Cancel</Link>}
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : bill ? "Save bill" : "Add bill"}</Button>
    </div>
  </form></Panel>;
}

function Step({ bill, operation, label, icon, variant = "secondary", children }: { bill: VendorBill; operation: "void" | "reopen" | "expense"; label: string; icon?: React.ReactNode; variant?: "primary" | "secondary"; children?: React.ReactNode }) {
  const [state, action, pending] = useActionState(changeVendorBill.bind(null, bill.id, bill.revision, operation), {});
  return <form action={action} className="sales-publish">
    {children}
    <Button variant={variant} disabled={pending}>{icon}{pending ? "Saving…" : label}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{state.message}</p>}
  </form>;
}

export function BillControls({ bill, canRecordExpense }: { bill: VendorBill; canRecordExpense: boolean }) {
  const untouched = bill.paid_cents === 0 && !bill.expense;
  return <div className="sales-controls">
    {bill.state !== "void" && !bill.expense && !bill.order?.booked && canRecordExpense && <Step bill={bill} operation="expense" label="Record as expense" icon={<Receipt size={16} aria-hidden="true" />}>
      <label className="checkbox-row"><input type="checkbox" name="billable" /> Billable to the customer</label>
    </Step>}
    {bill.expense && <Link className={buttonClass()} href={`/admin/expenses/${bill.expense.id}`}><Receipt size={16} aria-hidden="true" />View expense</Link>}
    {bill.state !== "void" && untouched && <Step bill={bill} operation="void" label="Void bill" icon={<Ban size={16} aria-hidden="true" />} />}
    {bill.state === "void" && <Step bill={bill} operation="reopen" label="Reopen bill" icon={<RotateCcw size={16} aria-hidden="true" />} />}
    {untouched && <DeleteDialog quiet label="Delete" title="Delete this bill?" description="It moves to Trash. Bills with payments or an expense can't be deleted."
      action={changeVendorBill.bind(null, bill.id, bill.revision, "delete")} />}
  </div>;
}

/** Payments made against the bill, and a form to record another while a balance is due. */
export function BillPayments({ bill, editable, methods }: { bill: VendorBill; editable: boolean; methods: BillOptions["methods"] }) {
  const [state, action, pending] = useActionState(payVendorBill.bind(null, bill.id, bill.revision), {});
  const payments = bill.payments ?? [];
  return <Panel><h2><Wallet size={18} aria-hidden="true" /> Payments</h2>
    {payments.length ? <ul className="tax-rate-list">{payments.map((payment) => <li key={payment.id} className="payment-row">
      <span><strong>{usd(payment.amount_cents)}</strong> on {formatDay(payment.paid_on)} · {paymentMethodLabels[payment.method]}{payment.reference ? ` · ${payment.reference}` : ""}
        {payment.recorded_by && <small className="muted"> · recorded by {payment.recorded_by}</small>}</span>
      {editable && <DeleteDialog quiet label="Remove" title={`Remove the ${usd(payment.amount_cents)} payment?`} description="The bill's balance goes back up by this amount." submitLabel="Remove"
        action={deleteBillPayment.bind(null, bill.id, bill.revision, payment.id)} />}
    </li>)}</ul> : <p className="muted">No payments yet.</p>}
    {editable && bill.balance_cents > 0 && <form action={action} className="form-stack" key={bill.revision}>
      <h3>Record a payment</h3>
      <div className="form-grid">
        <label className="field">Amount paid<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={14} defaultValue={money(bill.balance_cents)} /></span></label>
        <label className="field">Paid on<input type="date" name="paid_on" required defaultValue={todayInNewYork()} max={todayInNewYork()} /></label>
        <label className="field">How<select name="method" defaultValue="check">{methods.map((method) => <option key={method} value={method}>{paymentMethodLabels[method]}</option>)}</select></label>
        <label className="field">Reference (optional)<input name="reference" maxLength={120} placeholder="Check number" /></label>
      </div>
      <Notice state={state} />
      <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Record payment"}</Button></div>
    </form>}
  </Panel>;
}
