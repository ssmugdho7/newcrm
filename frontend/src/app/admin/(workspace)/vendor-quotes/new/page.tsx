import Link from "@/platform/link";
import { QuoteForm } from "@/components/purchasing/vendor-quote-forms";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { recordId, type OrderOptions } from "@/lib/purchasing";

export const generateMetadata = translatedTitle("Add vendor quote");

export default async function NewVendorQuote({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  await requirePermission("purchasing.manage");
  const vendor = recordId((await searchParams).vendor ?? "");
  const { data } = await crmApi<{ data: OrderOptions }>("/purchase-orders/options");
  return <>
    <Link href="/admin/vendor-quotes" className="back-link">{t("Back to vendor quotes")}</Link>
    <div className="page-heading"><div><h1>{t("Add vendor quote")}</h1><p>{t("Record the price a subcontractor or supplier gave you.")}</p></div></div>
    {data.vendors.length ? <QuoteForm options={data} vendor={vendor} />
      : <p className="notice">{t("Add a subcontractor or supplier first.")} <Link href="/admin/vendors/new">{t("Add vendor")}</Link></p>}
  </>;
}
