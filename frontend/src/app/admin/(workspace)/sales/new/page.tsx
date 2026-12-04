import Link from "next/link";
import { notFound } from "next/navigation";
import { SalesForm } from "@/components/sales/sales-form";
import { ApiError, crmApi, requireAdmin } from "@/lib/api";
import type { Page } from "@/lib/crm";

type Account = { id: number; name: string };
export default async function NewSalesDocument({ searchParams }: { searchParams: Promise<{ customer?: string; q?: string }> }) {
  await requireAdmin();
  const { customer, q } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  if (typeof customer === "string" && /^\d{1,15}$/.test(customer)) {
    const { data } = await crmApi<{ data: Account }>(`/customers/${customer}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    });
    return <><div className="page-heading"><div><h1>New sales document</h1><p>Save a draft before publishing.</p></div></div><SalesForm customer={data} /></>;
  }
  const params = new URLSearchParams({ q: search });
  const accounts = await crmApi<Page<Account>>(`/customers?${params}`);
  return <>
    <div className="page-heading"><div><h1>New sales document</h1><p>Choose a customer account to get started.</p></div></div>
    <div className="panel lead-form">
      <form className="form-stack" action="/admin/sales/new"><label className="field">Customer name<input name="q" defaultValue={search} /></label><div><button className="button secondary">Search</button></div></form>
      <ul>{accounts.data.map((account) => <li key={account.id}><Link href={`/admin/sales/new?customer=${account.id}`}>{account.name}</Link></li>)}</ul>
      {accounts.meta.total === 0 && <p>No matching accounts. <Link href="/admin/customers/new">Create a customer</Link></p>}
      {accounts.meta.total > 20 && <p>Showing the first 20 matches. Refine your search to find another account.</p>}
    </div>
  </>;
}
