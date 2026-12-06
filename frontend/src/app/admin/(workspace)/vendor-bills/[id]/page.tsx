import Link from "next/link";
import { notFound } from "next/navigation";
import { BillControls, BillForm, BillPayments } from "@/components/purchasing/vendor-bill-forms";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { billStateLabels, billTone, type BillOptions, type VendorBill } from "@/lib/vendor-bills";

export const metadata = { title: "Vendor bill" };

export default async function VendorBillPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: VendorBill }>(`/vendor-bills/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const options = editable ? (await crmApi<{ data: BillOptions }>("/vendor-bills/options")).data : null;
  const canEdit = options && data.state !== "void" && data.paid_cents === 0 && !data.expense;
  return <>
    <Link href="/admin/vendor-bills" className="back-link">Back to vendor bills</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">Vendor bill{data.number ? ` ${data.number}` : ""}</p><h1>{data.title}</h1>
      <p>{data.vendor && <Link href={`/admin/vendors/${data.vendor.id}`}>{data.vendor.name}</Link>}{data.project && <> · <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link></>}
        {data.order && <> · <Link href={`/admin/purchase-orders/${data.order.id}`}>Order {data.order.number}</Link></>}</p>
      <span className={`pill ${billTone[data.state]}`}>{billStateLabels[data.state]}</span>{data.overdue && <small className="field-error"> Overdue</small>}</div></div>
    <dl className="sales-facts">
      <div><dt>Amount</dt><dd>{usd(data.amount_cents)}</dd></div>
      <div><dt>Paid</dt><dd>{usd(data.paid_cents)}</dd></div>
      <div><dt>Balance</dt><dd>{usd(data.balance_cents)}</dd></div>
      <div><dt>Billed</dt><dd>{formatDay(data.billed_on)}</dd></div>
      {data.due_on && <div><dt>Due</dt><dd>{formatDay(data.due_on)}</dd></div>}
    </dl>
    {editable && <BillControls key={data.revision} bill={data} canRecordExpense={can(user, "sales.manage")} />}
    {data.order?.booked && !data.expense && <p className="field-hint">Its purchase order is already recorded as an expense, so this bill isn&apos;t booked again.</p>}
    <BillPayments key={`p${data.revision}`} bill={data} editable={editable && data.state !== "void"} methods={options?.methods ?? []} />
    {canEdit ? <><h2>Bill details</h2><BillForm key={data.revision} bill={data} options={options} /></> : <Panel>
      {data.notes ? <p className="preserve-lines">{data.notes}</p> : <p className="muted">No notes.</p>}
      {data.created_by && <p className="field-hint">Entered by {data.created_by}.{editable && data.state !== "void" ? " Remove its payments and expense to edit it." : ""}</p>}
    </Panel>}
  </>;
}
