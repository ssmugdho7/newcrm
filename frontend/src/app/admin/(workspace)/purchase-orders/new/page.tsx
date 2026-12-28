import Link from "@/platform/link";
import { OrderForm } from "@/components/purchasing/order-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { recordId, type OrderOptions } from "@/lib/purchasing";

export const generateMetadata = translatedTitle("New purchase order");

export default async function NewPurchaseOrder({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  await requirePermission("purchasing.manage");
  const vendor = recordId((await searchParams).vendor ?? "");
  const { data } = await crmApi<{ data: OrderOptions }>("/purchase-orders/options");
  return <>
    <Link href="/admin/purchase-orders" className="back-link">{t("Back to purchase orders")}</Link>
    <div className="page-heading"><div><h1>{t("New purchase order")}</h1><p>{t("Save it as a draft, then mark it ordered when you place it.")}</p></div></div>
    {data.vendors.length ? <OrderForm options={data} vendor={vendor} />
      : <p className="notice">{t("Add a subcontractor or supplier first.")} <Link href="/admin/vendors/new">{t("Add vendor")}</Link></p>}
  </>;
}
