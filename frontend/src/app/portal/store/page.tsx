import { notFound, redirect } from "@/platform/navigation";
import { OrderForm } from "@/components/store/order-form";
import { ApiError, crmApi, requireUser } from "@/lib/api";
import { portalCan } from "@/lib/crm";
import { translator } from "@/lib/i18n";
import type { StoreCatalog } from "@/lib/store";

export const metadata = { title: "Order services" };

export default async function PortalStore() {
  const user = await requireUser("customer");
  if (!portalCan(user, "invoices")) redirect("/portal?unavailable=invoices");
  const t = translator(user.locale === "es" ? "es" : "en");
  const catalog = await crmApi<StoreCatalog>("/public/store", { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <div className="page-heading"><div><h1>{t("Order services")}</h1><p>{catalog.meta.intro ?? t("Choose what you need. We'll confirm a time with you after you order.")}</p></div></div>
    {catalog.data.length === 0 ? <p className="muted">{t("Nothing is for sale right now.")}</p> : <OrderForm products={catalog.data} />}
  </>;
}
