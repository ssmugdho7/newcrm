import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { OrderControls, OrderEmail, OrderForm } from "@/components/purchasing/order-form";
import { DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import { orderStatusLabels, orderTone, type OrderOptions, type PurchaseOrder } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Purchase order");

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  early(editable && "/purchase-orders/options");
  const { data } = await crmApi<{ data: PurchaseOrder }>(`/purchase-orders/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const options = editable && data.status === "draft" ? (await crmApi<{ data: OrderOptions }>("/purchase-orders/options")).data : null;
  return <>
    <Link href="/admin/purchase-orders" className="back-link">{t("Back to purchase orders")}</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{t("Purchase order {number}", { number: data.number })}</p><h1>{data.title}</h1>
      <p>{data.vendor && <Link href={`/admin/vendors/${data.vendor.id}`}>{data.vendor.name}</Link>}{data.project && <> · <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link></>}</p>
      <span className={`pill ${orderTone[data.status]}`}>{t(orderStatusLabels[data.status])}</span>{data.late && <small className="field-error"> {t("Late")}</small>}</div></div>
    <dl className="sales-facts">
      <div><dt>{t("Total")}</dt><dd>{usd(data.total_cents)}</dd></div>
      {data.ordered_on && <div><dt>{t("Ordered")}</dt><dd>{formatDay(data.ordered_on, undefined, t.locale)}</dd></div>}
      {data.expected_on && <div><dt>{t("Expected")}</dt><dd>{formatDay(data.expected_on, undefined, t.locale)}</dd></div>}
      {data.received_on && <div><dt>{t("Received")}</dt><dd>{formatDay(data.received_on, undefined, t.locale)}</dd></div>}
    </dl>
    {editable && <OrderControls key={data.revision} order={data} canRecordExpense={can(user, "sales.manage")} />}
    {editable ? <OrderEmail key={`e${data.revision}`} order={data} /> : data.receipt_confirmed_at && <p className="notice success" role="status">{data.receipt_confirmed_by ? t("The vendor confirmed they received this order ({receipt_confirmed_by}).", { receipt_confirmed_by: data.receipt_confirmed_by }) : t("The vendor confirmed they received this order.")}</p>}
    {options ? <OrderForm key={data.revision} order={data} options={options} /> : <Panel>
      <DataTable label={t("Order items")}><thead><tr><th>{t("Item")}</th><th className="numeric">{t("Qty")}</th><th className="numeric">{t("Unit price")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
        <tbody>{(data.items ?? []).map((item, index) => <tr key={index}><th scope="row">{item.description}</th><td className="numeric">{item.quantity}</td>
          <td className="numeric">{usd(item.unit_cents)}</td><td className="numeric">{usd(item.quantity * item.unit_cents)}</td></tr>)}</tbody></DataTable>
      {data.notes && <p className="preserve-lines">{data.notes}</p>}
      {data.created_by && <p className="field-hint">{t("Created by {created_by}.", { created_by: data.created_by })}</p>}
    </Panel>}
  </>;
}
