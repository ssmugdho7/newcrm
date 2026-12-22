import Link from "next/link";
import { ArrowRight, Building2, Search } from "lucide-react";
import { notFound } from "next/navigation";
import { SalesForm } from "@/components/sales/sales-form";
import { ApiError, crmApi, getT, requirePermission } from "@/lib/api";
import type { Page } from "@/lib/crm";
import type { SalesSettings } from "@/lib/sales";

type Account = { id: number; name: string };
export default async function NewSalesDocument({ searchParams }: { searchParams: Promise<{ customer?: string; q?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { customer, q } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  if (typeof customer === "string" && /^\d{1,15}$/.test(customer)) {
    const [{ data }, settings] = await Promise.all([
      crmApi<{ data: Account }>(`/customers/${customer}`).catch((error) => {
        if (error instanceof ApiError && error.status === 404) notFound();
        throw error;
      }),
      crmApi<{ data: SalesSettings }>("/sales/settings"),
    ]);
    return <><div className="page-heading"><div><h1>{t("New sales document")}</h1><p>{t("Save a draft before publishing.")}</p></div></div><SalesForm customer={data} taxes={settings.data.taxes} /></>;
  }
  const params = new URLSearchParams({ q: search });
  const accounts = await crmApi<Page<Account>>(`/customers?${params}`);
  return <>
    <div className="page-heading"><div><h1>{t("New sales document")}</h1><p>{t("Choose a customer account to get started.")}</p></div></div>
    <div className="panel lead-form">
      <form className="filter-bar picker-search" action="/admin/sales/new">
        <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{t("Customer name")}</span>
          <input name="q" defaultValue={search} placeholder={t("Search customers by name…")} maxLength={100} /></label>
        <button className="button secondary">{t("Search")}</button>
      </form>
      <ul className="picker-list">{accounts.data.map((account) => <li key={account.id}>
        <Link href={`/admin/sales/new?customer=${account.id}`}><span className="metric-icon"><Building2 size={18} aria-hidden="true" /></span>
          <span>{account.name}</span><ArrowRight size={16} aria-hidden="true" /></Link></li>)}</ul>
      {accounts.meta.total === 0 && <p className="picker-note">{t("No matching accounts.")} <Link href="/admin/customers/new">{t("Create a customer")}</Link></p>}
      {accounts.meta.total > 20 && <p className="picker-note">{t("Showing the first 20 matches. Refine your search to find another account.")}</p>}
    </div>
  </>;
}
