import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { SalesForm } from "@/components/sales/sales-form";
import { ApiError, crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { Agreement, Milestone } from "@/lib/agreements";
import { salesBase, salesKinds, type SalesOptions, type SalesSettings } from "@/lib/sales";

export const generateMetadata = translatedTitle("New sales document");
const isId = (value?: string): value is string => typeof value === "string" && /^\d{1,15}$/.test(value);

/** The whole form, straight away. ?kind=, ?customer= and ?project= fill in where it was opened from, and ?agreement= (with ?milestone=) the contract it is for. */
export default async function NewSalesDocument({ searchParams }: { searchParams: Promise<{ customer?: string; kind?: string; project?: string; agreement?: string; milestone?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { customer: rawCustomer, kind: rawKind, project, agreement, milestone } = await searchParams;
  const kind = salesKinds.find((name) => name === rawKind) ?? "estimate";
  early("/sales/settings", `/sales/options${isId(rawCustomer) ? `?customer=${Number(rawCustomer)}` : ""}`);
  const customer = isId(rawCustomer) ? await crmApi<{ data: { id: number; name: string } }>(`/customers/${rawCustomer}`).then(({ data }) => ({ id: data.id, name: data.name })).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }) : null;
  const [settings, options] = await Promise.all([
    crmApi<{ data: SalesSettings }>("/sales/settings"),
    crmApi<{ data: SalesOptions }>(`/sales/options${customer ? `?customer=${customer.id}` : ""}`),
  ]);
  const contract = customer && isId(agreement) ? await crmApi<{ data: Agreement }>(`/agreements/${agreement}`).then(({ data }) => data.kind === "contract" && data.customer?.id === customer.id ? data : null).catch(() => null) : null;
  const step = contract && isId(milestone) ? await crmApi<{ data: Milestone[] }>(`/agreements/${contract.id}/milestones`).then(({ data }) => data.find(({ id }) => id === Number(milestone))).catch(() => undefined) : undefined;
  const projectId = isId(project) ? Number(project) : contract?.project?.id;
  const titles = { estimate: t("New estimate"), invoice: t("New invoice"), credit_note: t("New credit note") };
  const back = { estimate: t("Back to estimates"), invoice: t("Back to invoices"), credit_note: t("Back to credit notes") };
  return <>
    <Link href={salesBase[kind]} className="back-link">{back[kind]}</Link>
    <div className="page-heading"><div><h1>{titles[kind]}</h1><p>{t("Save a draft to check it first, or save and send it to the customer right away.")}</p></div></div>
    <SalesForm kind={kind} customer={customer} project={projectId && options.data.projects.some(({ id }) => id === projectId) ? projectId : null}
      contract={contract ? { id: contract.id, number: contract.number, title: contract.title, line: step ? { description: step.name, cents: step.amount_cents ?? 0 } : undefined } : undefined} taxes={settings.data.taxes} options={options.data} />
  </>;
}
