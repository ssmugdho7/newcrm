import Link from "next/link";
import { notFound } from "next/navigation";
import { SalesForm } from "@/components/sales/sales-form";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { salesBase, salesKinds, type SalesOptions, type SalesSettings } from "@/lib/sales";

export const generateMetadata = translatedTitle("New sales document");
const isId = (value?: string): value is string => typeof value === "string" && /^\d{1,15}$/.test(value);

/** The whole form, straight away. ?kind=, ?customer= and ?project= fill in where it was opened from. */
export default async function NewSalesDocument({ searchParams }: { searchParams: Promise<{ customer?: string; kind?: string; project?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { customer: rawCustomer, kind: rawKind, project } = await searchParams;
  const kind = salesKinds.find((name) => name === rawKind) ?? "estimate";
  const customer = isId(rawCustomer) ? await crmApi<{ data: { id: number; name: string } }>(`/customers/${rawCustomer}`).then(({ data }) => ({ id: data.id, name: data.name })).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }) : null;
  const [settings, options] = await Promise.all([
    crmApi<{ data: SalesSettings }>("/sales/settings"),
    crmApi<{ data: SalesOptions }>(`/sales/options${customer ? `?customer=${customer.id}` : ""}`),
  ]);
  const titles = { estimate: t("New estimate"), invoice: t("New invoice"), credit_note: t("New credit note") };
  const back = { estimate: t("Back to estimates"), invoice: t("Back to invoices"), credit_note: t("Back to credit notes") };
  return <>
    <Link href={salesBase[kind]} className="back-link">{back[kind]}</Link>
    <div className="page-heading"><div><h1>{titles[kind]}</h1><p>{t("Save a draft to check it first, or save and send it to the customer right away.")}</p></div></div>
    <SalesForm kind={kind} customer={customer} project={isId(project) && options.data.projects.some(({ id }) => id === Number(project)) ? Number(project) : null} taxes={settings.data.taxes} options={options.data} />
  </>;
}
