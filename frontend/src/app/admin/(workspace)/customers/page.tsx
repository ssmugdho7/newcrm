import Link from "next/link";
import { Plus, Search, UsersRound } from "lucide-react";
import { Button, buttonClass, DataTable, Panel } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import type { Page } from "@/lib/crm";
import { pageNumber } from "./_components/server";
import type { Account } from "./_components/types";

export const metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requirePermission("customers.manage");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const page = pageNumber(params.page);
  const { data, meta } = await crmApi<Page<Account>>(`/customers?${new URLSearchParams({ q, page: String(page) })}`);
  const href = (target: number) => `/admin/customers?${new URLSearchParams({ q, page: String(target) })}`;
  return <>
    <div className="page-heading"><div><p className="eyebrow">Relationships</p><h1>Customers</h1><p>Manage customer accounts and portal contacts.</p></div>
      <Link className={buttonClass({ variant: "primary" })} href="/admin/customers/new"><Plus size={18} /> New customer</Link></div>
    <Panel>
      <form action="/admin/customers" className="filter-bar">
        <label className="search-field"><Search size={18} /><span className="visually-hidden">Search customers</span><input name="q" maxLength={100} defaultValue={q} placeholder="Search name or phone…" /></label>
        <Button>Search</Button>
        {q && <Link href="/admin/customers" className={buttonClass({ variant: "ghost" })}>Clear</Link>}
      </form>
      {data.length > 0 ? <DataTable label="Customers">
        <thead><tr><th scope="col">Customer</th><th scope="col">Main phone</th><th scope="col">Contacts</th></tr></thead>
        <tbody>{data.map(account => <tr key={account.id}>
          <th scope="row"><Link href={`/admin/customers/${account.id}`}>{account.name}</Link></th>
          <td>{account.phone || "—"}</td><td>{account.contacts_count ?? 0}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><UsersRound size={25} /><h2>No customers found</h2><p>{q ? "Try another search." : "Create a customer to track contacts and projects."}</p></div>}
      <div className="table-footer"><span>{meta.total} {meta.total === 1 ? "customer" : "customers"}</span>
        {(meta.last_page > 1 || meta.current_page > 1) && <nav className="pager" aria-label="Customer pages">
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(Math.min(meta.current_page - 1, meta.last_page))}>Previous</Link>}
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(meta.current_page + 1)}>Next</Link>}
        </nav>}
      </div>
    </Panel>
  </>;
}
