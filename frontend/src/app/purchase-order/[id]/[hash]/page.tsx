import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { PrintButton } from "@/components/print-button";
import { ConfirmReceipt } from "@/components/purchasing/confirm-receipt";
import { DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import type { PublicPurchaseOrder } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";

export const metadata = { title: "Your purchase order", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** The signed-out page behind the link emailed to a vendor. */
export default async function PublicPurchaseOrderPage({ params }: { params: Promise<{ id: string; hash: string }> }) {
  const { id, hash } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^[A-Za-z0-9]{40}$/.test(hash)) notFound();
  const { data } = await crmApi<{ data: PublicPurchaseOrder }>(`/public/purchase-orders/${id}/${hash}`, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  return <div className="portal">
    <header className="portal-header no-print"><Brand /></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading sales-heading"><div><p className="eyebrow">Purchase order {data.number}</p><h1>{data.title}</h1>
        <p>From {data.company} to {data.vendor ?? "you"}{data.project ? `, for ${data.project}` : ""}</p></div><PrintButton /></div>
      <dl className="sales-facts">
        <div><dt>Total</dt><dd>{usd(data.total_cents)}</dd></div>
        {data.ordered_on && <div><dt>Ordered</dt><dd>{formatDay(data.ordered_on)}</dd></div>}
        {data.expected_on && <div><dt>Needed by</dt><dd>{formatDay(data.expected_on)}</dd></div>}
      </dl>
      {data.message && <Panel><h2>Message</h2><p className="preserve-lines">{data.message}</p></Panel>}
      <Panel>
        <DataTable label="Order lines"><thead><tr><th>Item</th><th className="numeric">Qty</th><th className="numeric">Unit price</th><th className="numeric">Amount</th></tr></thead>
          <tbody>{data.items.map((item, index) => <tr key={index}><th scope="row">{item.description}</th><td className="numeric">{item.quantity}</td>
            <td className="numeric">{usd(item.unit_cents)}</td><td className="numeric">{usd(item.quantity * item.unit_cents)}</td></tr>)}</tbody></DataTable>
        <p className="order-total">Total <strong>{usd(data.total_cents)}</strong></p>
      </Panel>
      {data.receipt_confirmed_at ? <p className="notice success" role="status">Received{data.receipt_confirmed_by ? ` by ${data.receipt_confirmed_by}` : ""}. Thank you!</p>
        : <div className="no-print"><ConfirmReceipt id={data.id} hash={hash} /></div>}
    </main>
  </div>;
}
