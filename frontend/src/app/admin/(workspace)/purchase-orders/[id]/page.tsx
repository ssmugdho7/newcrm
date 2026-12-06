import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderControls, OrderEmail, OrderForm } from "@/components/purchasing/order-form";
import { DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import { orderStatusLabels, orderTone, type OrderOptions, type PurchaseOrder } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";

export const metadata = { title: "Purchase order" };

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: PurchaseOrder }>(`/purchase-orders/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const options = editable && data.status === "draft" ? (await crmApi<{ data: OrderOptions }>("/purchase-orders/options")).data : null;
  return <>
    <Link href="/admin/purchase-orders" className="back-link">Back to purchase orders</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">Purchase order {data.number}</p><h1>{data.title}</h1>
      <p>{data.vendor && <Link href={`/admin/vendors/${data.vendor.id}`}>{data.vendor.name}</Link>}{data.project && <> · <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link></>}</p>
      <span className={`pill ${orderTone[data.status]}`}>{orderStatusLabels[data.status]}</span>{data.late && <small className="field-error"> Late</small>}</div></div>
    <dl className="sales-facts">
      <div><dt>Total</dt><dd>{usd(data.total_cents)}</dd></div>
      {data.ordered_on && <div><dt>Ordered</dt><dd>{formatDay(data.ordered_on)}</dd></div>}
      {data.expected_on && <div><dt>Expected</dt><dd>{formatDay(data.expected_on)}</dd></div>}
      {data.received_on && <div><dt>Received</dt><dd>{formatDay(data.received_on)}</dd></div>}
    </dl>
    {editable && <OrderControls key={data.revision} order={data} canRecordExpense={can(user, "sales.manage")} />}
    {editable ? <OrderEmail key={`e${data.revision}`} order={data} /> : data.receipt_confirmed_at && <p className="notice success" role="status">The vendor confirmed they received this order{data.receipt_confirmed_by ? ` (${data.receipt_confirmed_by})` : ""}.</p>}
    {options ? <OrderForm key={data.revision} order={data} options={options} /> : <Panel>
      <DataTable label="Order items"><thead><tr><th>Item</th><th className="numeric">Qty</th><th className="numeric">Unit price</th><th className="numeric">Amount</th></tr></thead>
        <tbody>{(data.items ?? []).map((item, index) => <tr key={index}><th scope="row">{item.description}</th><td className="numeric">{item.quantity}</td>
          <td className="numeric">{usd(item.unit_cents)}</td><td className="numeric">{usd(item.quantity * item.unit_cents)}</td></tr>)}</tbody></DataTable>
      {data.notes && <p className="preserve-lines">{data.notes}</p>}
      {data.created_by && <p className="field-hint">Created by {data.created_by}.</p>}
    </Panel>}
  </>;
}
