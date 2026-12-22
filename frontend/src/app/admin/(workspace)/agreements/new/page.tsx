import Link from "next/link";
import { ArrowRight, Building2, Search, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { AgreementForm } from "@/components/agreements/agreement-form";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { agreementKinds, type AgreementKind } from "@/lib/agreements";
import type { Page } from "@/lib/crm";

type Party = { id: number; name: string };

export const generateMetadata = translatedTitle("New contract or proposal");

export default async function NewAgreement({ searchParams }: { searchParams: Promise<{ kind?: string; customer?: string; lead?: string; q?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { kind: rawKind, customer, lead, q } = await searchParams;
  const kind: AgreementKind = rawKind === "proposal" ? "proposal" : "contract";
  const label = agreementKinds[kind].toLowerCase();
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  const heading = <div className="page-heading"><div><h1>{t("New {label}", { label: t(label) })}</h1><p>{kind === "contract" ? t("Choose the customer, then write the terms.") : t("Choose a customer or a lead, then write the offer.")}</p></div></div>;
  const load = (path: string) => crmApi<{ data: Party }>(path).then((result) => result.data).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) notFound();
    throw error;
  });
  if (typeof customer === "string" && /^\d{1,15}$/.test(customer)) return <>{heading}<AgreementForm kind={kind} customer={await load(`/customers/${customer}`)} /></>;
  if (kind === "proposal" && typeof lead === "string" && /^\d{1,15}$/.test(lead)) return <>{heading}<AgreementForm kind={kind} lead={await load(`/leads/${lead}`)} /></>;

  const params = new URLSearchParams({ q: search });
  const [accounts, leads] = await Promise.all([
    crmApi<Page<Party>>(`/customers?${params}`),
    kind === "proposal" ? crmApi<Page<Party>>(`/leads?${params}`).catch(() => null) : null,
  ]);
  return <>
    {heading}
    <div className="panel lead-form">
      <form className="filter-bar picker-search" action="/admin/agreements/new">
        <input type="hidden" name="kind" value={kind} />
        <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{kind === "proposal" ? t("Customer or lead name") : t("Customer name")}</span>
          <input name="q" defaultValue={search} placeholder={kind === "proposal" ? t("Search customers and leads…") : t("Search customers by name…")} maxLength={100} /></label>
        <button className="button secondary">{t("Search")}</button>
      </form>
      <h2 className="picker-heading">{t("Customers")}</h2>
      <ul className="picker-list">{accounts.data.map((account) => <li key={account.id}>
        <Link href={`/admin/agreements/new?kind=${kind}&customer=${account.id}`}><span className="metric-icon"><Building2 size={18} aria-hidden="true" /></span>
          <span>{account.name}</span><ArrowRight size={16} aria-hidden="true" /></Link></li>)}</ul>
      {accounts.meta.total === 0 && <p className="picker-note">{t("No matching customers.")}</p>}
      {leads && <>
        <h2 className="picker-heading">{t("Leads")}</h2>
        <ul className="picker-list">{leads.data.slice(0, 20).map((item) => <li key={item.id}>
          <Link href={`/admin/agreements/new?kind=proposal&lead=${item.id}`}><span className="metric-icon"><UserRound size={18} aria-hidden="true" /></span>
            <span>{item.name}</span><ArrowRight size={16} aria-hidden="true" /></Link></li>)}</ul>
        {leads.meta.total === 0 && <p className="picker-note">{t("No matching leads.")}</p>}
      </>}
    </div>
  </>;
}
