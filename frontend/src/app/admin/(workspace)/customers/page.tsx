import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import Link from "next/link";
import { Plus, Search, UsersRound } from "lucide-react";
import { Button, buttonClass, DataTable, Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { CustomerGroup } from "@/components/customers/assignments";
import type { Page } from "@/lib/crm";
import { pageNumber } from "./_components/server";
import type { Account } from "./_components/types";

export const generateMetadata = translatedTitle("Customers");

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; group?: string; manager?: string; tag?: string }> }) {
  const t = await getT();
  const viewer = await requirePermission("customers.manage");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const page = pageNumber(params.page);
  const group = typeof params.group === "string" && /^\d{1,9}$/.test(params.group) ? params.group : "";
  const manager = params.manager === "me" ? String(viewer.id) : "";
  const tag = tagParam(params.tag);
  const filters = { q, ...(group ? { group } : {}), ...(manager ? { manager } : {}), ...(tag ? { tag } : {}) };
  const [{ data, meta }, groups] = await Promise.all([
    crmApi<Page<Account>>(`/customers?${new URLSearchParams({ ...filters, page: String(page) })}`),
    crmApi<{ data: CustomerGroup[] }>("/customer-groups").then((result) => result.data),
  ]);
  const href = (target: number) => `/admin/customers?${new URLSearchParams({ q, ...(group ? { group } : {}), ...(manager ? { manager: "me" } : {}), ...(tag ? { tag } : {}), page: String(target) })}`;
  const filtered = Boolean(q || group || manager || tag);
  return <>
    <div className="page-heading"><div><p className="eyebrow">{t("Relationships")}</p><h1>{t("Customers")}</h1><p>{t("Manage customer accounts and portal contacts.")}</p></div>
      <div className="calendar-tools"><Link className={buttonClass()} href="/admin/customers/groups">{t("Groups")}</Link>
        <Link className={buttonClass({ variant: "primary" })} href="/admin/customers/new"><Plus size={18} /> {t("New customer")}</Link></div></div>
    <Panel>
      <form action="/admin/customers" className="filter-bar">
        <label className="search-field"><Search size={18} /><span className="visually-hidden">{t("Search customers")}</span><input name="q" maxLength={100} defaultValue={q} placeholder={t("Search name, contact, email or phone…")} /></label>
        <label className="field compact-field"><span className="visually-hidden">{t("Group")}</span><select name="group" defaultValue={group}>
          <option value="">{t("All groups")}</option>{groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <TagFilter list="customer" value={tag} />
        <label className="staff-option"><input type="checkbox" name="manager" value="me" defaultChecked={Boolean(manager)} /> {t("Only customers I manage")}</label>
        <Button>{t("Search")}</Button>
        {filtered && <Link href="/admin/customers" className={buttonClass({ variant: "ghost" })}>{t("Clear")}</Link>}
      </form>
      {data.length > 0 ? <DataTable label={t("Customers")}>
        <thead><tr><th scope="col">{t("Customer")}</th><th scope="col">{t("Main phone")}</th><th scope="col">{t("Contacts")}</th><th scope="col">{t("Account manager")}</th></tr></thead>
        <tbody>{data.map(account => <tr key={account.id}>
          <th scope="row"><Link href={`/admin/customers/${account.id}`}>{account.name}</Link></th>
          <td>{account.phone || "—"}</td><td>{account.contacts_count ?? 0}</td>
          <td>{account.managers?.map(({ name }) => name).join(", ") || "—"}{account.groups?.length ? <span className="muted"> · {account.groups.map(({ name }) => name).join(", ")}</span> : null}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><UsersRound size={25} /><h2>{t("No customers found")}</h2><p>{filtered ? t("Try another search or filter.") : t("Create a customer to track contacts and projects.")}</p></div>}
      <div className="table-footer"><span>{meta.total} {meta.total === 1 ? t("customer") : t("customers")}</span>
        {(meta.last_page > 1 || meta.current_page > 1) && <nav className="pager" aria-label={t("Customer pages")}>
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(Math.min(meta.current_page - 1, meta.last_page))}>{t("Previous")}</Link>}
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(meta.current_page + 1)}>{t("Next")}</Link>}
        </nav>}
      </div>
    </Panel>
  </>;
}
