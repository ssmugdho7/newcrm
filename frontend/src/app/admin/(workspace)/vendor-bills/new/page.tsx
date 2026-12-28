import Link from "@/platform/link";
import { BillForm } from "@/components/purchasing/vendor-bill-forms";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { recordId } from "@/lib/purchasing";
import type { BillOptions } from "@/lib/vendor-bills";

export const generateMetadata = translatedTitle("Add vendor bill");

export default async function NewVendorBill({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  await requirePermission("purchasing.manage");
  const raw = await searchParams;
  const { data } = await crmApi<{ data: BillOptions }>("/vendor-bills/options");
  return <>
    <Link href="/admin/vendor-bills" className="back-link">{t("Back to vendor bills")}</Link>
    <div className="page-heading"><div><h1>{t("Add vendor bill")}</h1><p>{t("Enter the bill as the subcontractor or supplier sent it, then record payments as you make them.")}</p></div></div>
    {data.vendors.length ? <BillForm options={data} preset={{ vendor: recordId(raw.vendor ?? ""), order: recordId(raw.order ?? "") }} />
      : <p className="notice">{t("Add a subcontractor or supplier first.")} <Link href="/admin/vendors/new">{t("Add vendor")}</Link></p>}
  </>;
}
