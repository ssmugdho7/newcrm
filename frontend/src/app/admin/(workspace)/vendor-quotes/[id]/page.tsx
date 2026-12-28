import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { QuoteControls, QuoteForm } from "@/components/purchasing/vendor-quote-forms";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import type { OrderOptions } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";
import { quoteStatusLabels, quoteTone, type VendorQuote } from "@/lib/vendor-bills";

export const generateMetadata = translatedTitle("Vendor quote");

export default async function VendorQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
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
    <Link href="/admin/vendor-quotes" className="back-link">{t("Back to vendor quotes")}</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{data.number ? t("Vendor quote {number}", { number: data.number }) : t("Vendor quote")}</p><h1>{data.title}</h1>
      <p>{data.vendor && <Link href={`/admin/vendors/${data.vendor.id}`}>{data.vendor.name}</Link>}{data.project && <> · <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link></>}</p>
      <span className={`pill ${quoteTone[data.status]}`}>{t(quoteStatusLabels[data.status])}</span>{data.expired && <small className="field-error"> {t("Expired")}</small>}</div></div>
    <dl className="sales-facts">
      <div><dt>{t("Amount")}</dt><dd>{usd(data.amount_cents)}</dd></div>
      {data.quoted_on && <div><dt>{t("Quoted")}</dt><dd>{formatDay(data.quoted_on, undefined, t.locale)}</dd></div>}
      {data.valid_until && <div><dt>{t("Good until")}</dt><dd>{formatDay(data.valid_until, undefined, t.locale)}</dd></div>}
    </dl>
    {editable && <QuoteControls key={data.revision} quote={data} />}
    {data.status === "accepted" && !data.order && data.vendor && !data.vendor.active && <p className="field-hint">{t("This vendor is inactive, so the quote can't become an order.")}</p>}
    {options ? <><h2>{t("Quote details")}</h2><QuoteForm key={data.revision} quote={data} options={options} /></> : <Panel>
      {data.notes ? <p className="preserve-lines">{data.notes}</p> : <p className="muted">{t("No notes.")}</p>}
      {data.created_by && <p className="field-hint">{t("Entered by {created_by}.", { created_by: data.created_by })}</p>}
    </Panel>}
  </>;
}
