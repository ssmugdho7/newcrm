import Link from "next/link";
import { HardHat, Plus, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { insuranceLabels, vendorTypeLabels, type Vendor, type VendorType } from "@/lib/purchasing";

export const metadata = { title: "Subcontractors and suppliers" };
const notices: Record<string, string> = { deleted: "Vendor moved to Trash." };

export default async function Vendors({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("purchasing.view");
  const raw = await searchParams;
  const type = raw.type === "subcontractor" || raw.type === "supplier" ? raw.type as VendorType : "";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const application = raw.application === "pending" || raw.application === "rejected" ? raw.application : "";
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ type, q, application }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Page<Vendor> & { meta: { pending_applications?: number } }>(`/vendors?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/vendors?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>Subcontractors and suppliers</h1><p>Who you buy work and materials from, with their licence and insurance. Subcontractors can apply at <Link href="/forms/subcontractor-application">/forms/subcontractor-application</Link>.</p></div>
      {can(user, "purchasing.manage") && <Link href="/admin/vendors/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Add vendor</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{notices[raw.saved]}</p>}
    {(meta.pending_applications ?? 0) > 0 && application !== "pending" && <p className="notice info" role="status">
      {meta.pending_applications} subcontractor {meta.pending_applications === 1 ? "application is" : "applications are"} waiting for review. <Link href="/admin/vendors?application=pending">Review applications</Link></p>}
    <Panel>
      <form className="filter-bar" action="/admin/vendors">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search vendors</span><input name="q" defaultValue={q} placeholder="Search name, trade or contact…" maxLength={100} /></label>
        <label className="compact-field">Type<select name="type" defaultValue={type}><option value="">All</option><option value="subcontractor">Subcontractors</option><option value="supplier">Suppliers</option></select></label>
        <label className="compact-field">Applications<select name="application" defaultValue={application}><option value="">Any</option><option value="pending">Waiting for review</option><option value="rejected">Rejected</option></select></label>
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/vendors" className="button ghost">Clear</Link>}
      </form>
      {data.length ? <DataTable label="Subcontractors and suppliers"><thead><tr><th>Name</th><th>Trade</th><th>Contact</th><th>Status</th></tr></thead>
        <tbody>{data.map((vendor) => <tr key={vendor.id}>
          <th scope="row"><Link href={`/admin/vendors/${vendor.id}`}>{vendor.name}</Link><div><small>{vendorTypeLabels[vendor.type]}</small></div></th>
          <td>{vendor.trade ?? <span className="muted">—</span>}</td>
          <td>{vendor.contact_name ?? vendor.email ?? vendor.phone ?? <span className="muted">—</span>}</td>
          <td>{vendor.application_status === "pending" ? <span className="pill pill-draft">Applied</span>
            : !vendor.active ? <span className="pill pill-closed">Inactive</span>
            : vendor.insurance_warning ? <span className={`pill ${vendor.insurance_warning === "expiring" ? "pill-awaiting" : "pill-lost"}`}>{insuranceLabels[vendor.insurance_warning]}</span>
            : <span className="pill pill-won">Active</span>}
            {vendor.open_orders ? <div><small>{vendor.open_orders} open {vendor.open_orders === 1 ? "order" : "orders"}</small></div> : null}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><HardHat size={28} aria-hidden="true" /><h3>{filtered ? "No vendors match" : "No vendors yet"}</h3><p>{filtered ? "Try another search or type." : "Add the subcontractors and suppliers you work with."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Vendor pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
