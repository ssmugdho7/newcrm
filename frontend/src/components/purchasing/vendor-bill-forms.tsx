"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { Ban, Receipt, RotateCcw, Wallet } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changeVendorBill, deleteBillPayment, payVendorBill, saveVendorBill, type BillState } from "@/lib/vendor-bill-actions";
import { vendorTypeLabels } from "@/lib/purchasing";
import { formatDay, todayInNewYork, usd } from "@/lib/sales";
import { paymentMethodLabels, type BillOptions, type VendorBill } from "@/lib/vendor-bills";
import { useT } from "@/components/i18n-provider";

const money = (cents: number | undefined) => cents ? (cents / 100).toFixed(2) : "";

function Notice({ state }: { state: BillState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

/** A bill as the vendor sent it. Picking an order fills in its vendor, project, title and total. */
export function BillForm({ bill, options, preset }: { bill?: VendorBill; options: BillOptions; preset?: { vendor?: number | null; order?: number | null } }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveVendorBill.bind(null, bill?.id ?? null, bill?.revision ?? null), {});
  const presetOrder = options.orders.find((order) => order.id === (bill?.order?.id ?? preset?.order));
  const [vendor, setVendor] = useState<string>(String(bill?.vendor?.id ?? presetOrder?.vendor_id ?? preset?.vendor ?? ""));
  const [orderId, setOrderId] = useState<string>(String(presetOrder?.id ?? ""));
  const [project, setProject] = useState<string>(String(bill?.project?.id ?? presetOrder?.project_id ?? ""));
  const [title, setTitle] = useState(bill?.title ?? presetOrder?.title ?? "");
  const [amount, setAmount] = useState(money(bill?.amount_cents ?? presetOrder?.total_cents));
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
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
      <label className="field">{t("Subcontractor or supplier")}<select name="vendor_id" required value={vendor} onChange={(event) => { setVendor(event.target.value); setOrderId(""); }}>
        <option value="" disabled>{t("Choose…")}</option>
        {vendors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({t(vendorTypeLabels[entry.type])})</option>)}</select>{error("vendor_id")}</label>
      <label className="field">{t("Their bill number (optional)")}<input name="number" maxLength={60} defaultValue={bill?.number ?? ""} />{error("number")}</label>
    </div>
    <div className="form-grid">
      <label className="field">{t("For purchase order (optional)")}<select name="purchase_order_id" value={orderId} onChange={(event) => pickOrder(event.target.value)} disabled={!orders.length}>
        <option value="">{orders.length ? t("No order") : t("No orders for this vendor")}</option>
        {orders.map((order) => <option key={order.id} value={order.id}>{order.number} · {order.title}</option>)}</select>{error("purchase_order_id")}</label>
      <label className="field">{t("Project")}<select name="project_id" value={project} onChange={(event) => setProject(event.target.value)}>
        <option value="">{t("No project")}</option>{options.projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>{error("project_id")}</label>
    </div>
    <label className="field">{t("What is it for?")}<input name="title" required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("Roof labor, phase 1")} />{error("title")}</label>
    <div className="form-grid">
      <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={14} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></span>{error("amount_cents")}</label>
      <label className="field">{t("Bill date")}<input type="date" name="billed_on" required defaultValue={bill?.billed_on ?? todayInNewYork()} />{error("billed_on")}</label>
      <label className="field">{t("Due date (optional)")}<input type="date" name="due_on" defaultValue={bill?.due_on ?? ""} />{error("due_on")}</label>
    </div>
    <label className="field">{t("Notes")}<textarea name="notes" rows={3} maxLength={3000} defaultValue={bill?.notes ?? ""} /></label>
    <Notice state={state} />
    <div className="form-actions">
      {!bill && <Link className={buttonClass()} href="/admin/vendor-bills">{t("Cancel")}</Link>}
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : bill ? t("Save bill") : t("Add bill")}</Button>
    </div>
  </form></Panel>;
}

function Step({ bill, operation, label, icon, variant = "secondary", children }: { bill: VendorBill; operation: "void" | "reopen" | "expense"; label: string; icon?: React.ReactNode; variant?: "primary" | "secondary"; children?: React.ReactNode }) {
  const t = useT();
  const [state, action, pending] = useActionState(changeVendorBill.bind(null, bill.id, bill.revision, operation), {});
  return <form action={action} className="sales-publish">
    {children}
    <Button variant={variant} disabled={pending}>{icon}{pending ? t("Saving…") : label}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{t(state.message)}</p>}
  </form>;
}

export function BillControls({ bill, canRecordExpense }: { bill: VendorBill; canRecordExpense: boolean }) {
  const t = useT();
  const untouched = bill.paid_cents === 0 && !bill.expense;
  return <div className="sales-controls">
    {bill.state !== "void" && !bill.expense && !bill.order?.booked && canRecordExpense && <Step bill={bill} operation="expense" label={t("Record as expense")} icon={<Receipt size={16} aria-hidden="true" />}>
      <label className="checkbox-row"><input type="checkbox" name="billable" /> {t("Billable to the customer")}</label>
    </Step>}
    {bill.expense && <Link className={buttonClass()} href={`/admin/expenses/${bill.expense.id}`}><Receipt size={16} aria-hidden="true" />{t("View expense")}</Link>}
    {bill.state !== "void" && untouched && <Step bill={bill} operation="void" label={t("Void bill")} icon={<Ban size={16} aria-hidden="true" />} />}
    {bill.state === "void" && <Step bill={bill} operation="reopen" label={t("Reopen bill")} icon={<RotateCcw size={16} aria-hidden="true" />} />}
    {untouched && <DeleteDialog quiet label={t("Delete")} title={t("Delete this bill?")} description={t("It moves to Trash. Bills with payments or an expense can't be deleted.")}
      action={changeVendorBill.bind(null, bill.id, bill.revision, "delete")} />}
  </div>;
}

/** Payments made against the bill, and a form to record another while a balance is due. */
export function BillPayments({ bill, editable, methods }: { bill: VendorBill; editable: boolean; methods: BillOptions["methods"] }) {
  const t = useT();
  const [state, action, pending] = useActionState(payVendorBill.bind(null, bill.id, bill.revision), {});
  const payments = bill.payments ?? [];
  return <Panel><h2><Wallet size={18} aria-hidden="true" /> {t("Payments")}</h2>
    {payments.length ? <ul className="tax-rate-list">{payments.map((payment) => <li key={payment.id} className="payment-row">
      <span><strong>{usd(payment.amount_cents)}</strong> {t("on {date}", { date: formatDay(payment.paid_on, undefined, t.locale) })} · {t(paymentMethodLabels[payment.method])}{payment.reference ? ` · ${payment.reference}` : ""}
        {payment.recorded_by && <small className="muted"> · {t("recorded by {recorded_by}", { recorded_by: payment.recorded_by })}</small>}</span>
      {editable && <DeleteDialog quiet label={t("Remove")} title={t("Remove the {amount} payment?", { amount: usd(payment.amount_cents) })} description={t("The bill's balance goes back up by this amount.")} submitLabel={t("Remove")}
        action={deleteBillPayment.bind(null, bill.id, bill.revision, payment.id)} />}
    </li>)}</ul> : <p className="muted">{t("No payments yet.")}</p>}
    {editable && bill.balance_cents > 0 && <form action={action} className="form-stack" key={bill.revision}>
      <h3>{t("Record a payment")}</h3>
      <div className="form-grid">
        <label className="field">{t("Amount paid")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={14} defaultValue={money(bill.balance_cents)} /></span></label>
        <label className="field">{t("Paid on")}<input type="date" name="paid_on" required defaultValue={todayInNewYork()} max={todayInNewYork()} /></label>
        <label className="field">{t("How")}<select name="method" defaultValue="check">{methods.map((method) => <option key={method} value={method}>{t(paymentMethodLabels[method])}</option>)}</select></label>
        <label className="field">{t("Reference (optional)")}<input name="reference" maxLength={120} placeholder={t("Check number")} /></label>
      </div>
      <Notice state={state} />
      <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Record payment")}</Button></div>
    </form>}
  </Panel>;
}
