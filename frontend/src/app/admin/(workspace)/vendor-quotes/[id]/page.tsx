import Link from "next/link";
import { notFound } from "next/navigation";
import { QuoteControls, QuoteForm } from "@/components/purchasing/vendor-quote-forms";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import type { OrderOptions } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";
import { quoteStatusLabels, quoteTone, type VendorQuote } from "@/lib/vendor-bills";

export const metadata = { title: "Vendor quote" };

export default async function VendorQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: VendorQuote }>(`/vendor-quotes/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const options = editable && data.status === "received" ? (await crmApi<{ data: OrderOptions }>("/purchase-orders/options")).data : null;
  return <>
    <Link href="/admin/vendor-quotes" className="back-link">Back to vendor quotes</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">Vendor quote{data.number ? ` ${data.number}` : ""}</p><h1>{data.title}</h1>
      <p>{data.vendor && <Link href={`/admin/vendors/${data.vendor.id}`}>{data.vendor.name}</Link>}{data.project && <> · <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link></>}</p>
      <span className={`pill ${quoteTone[data.status]}`}>{quoteStatusLabels[data.status]}</span>{data.expired && <small className="field-error"> Expired</small>}</div></div>
    <dl className="sales-facts">
      <div><dt>Amount</dt><dd>{usd(data.amount_cents)}</dd></div>
      {data.quoted_on && <div><dt>Quoted</dt><dd>{formatDay(data.quoted_on)}</dd></div>}
      {data.valid_until && <div><dt>Good until</dt><dd>{formatDay(data.valid_until)}</dd></div>}
    </dl>
    {editable && <QuoteControls key={data.revision} quote={data} />}
    {data.status === "accepted" && !data.order && data.vendor && !data.vendor.active && <p className="field-hint">This vendor is inactive, so the quote can&apos;t become an order.</p>}
    {options ? <><h2>Quote details</h2><QuoteForm key={data.revision} quote={data} options={options} /></> : <Panel>
      {data.notes ? <p className="preserve-lines">{data.notes}</p> : <p className="muted">No notes.</p>}
      {data.created_by && <p className="field-hint">Entered by {data.created_by}.</p>}
    </Panel>}
  </>;
}
