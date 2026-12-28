import Link from "@/platform/link";
import { HardHat, Plus, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { insuranceLabels, vendorTypeLabels, type Vendor, type VendorType } from "@/lib/purchasing";

export const generateMetadata = translatedTitle("Subcontractors and suppliers");
const notices: Record<string, string> = { deleted: "Vendor moved to Trash." };

export default async function Vendors({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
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
    <div className="page-heading"><div><h1>{t("Subcontractors and suppliers")}</h1><p>{t("Who you buy work and materials from, with their licence and insurance. Subcontractors can apply at")} <Link href="/forms/subcontractor-application">/{t("forms/subcontractor-application")}</Link>.</p></div>
      {can(user, "purchasing.manage") && <Link href="/admin/vendors/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Add vendor")}</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{t(notices[raw.saved])}</p>}
    {(meta.pending_applications ?? 0) > 0 && application !== "pending" && <p className="notice info" role="status">
      {meta.pending_applications} {meta.pending_applications === 1 ? t("subcontractor application is waiting for review.") : t("subcontractor applications are waiting for review.")} <Link href="/admin/vendors?application=pending">{t("Review applications")}</Link></p>}
    <Panel>
      <form className="filter-bar" action="/admin/vendors">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search vendors")}</span><input name="q" defaultValue={q} placeholder={t("Search name, trade or contact…")} maxLength={100} /></label>
        <label className="compact-field">{t("Type")}<select name="type" defaultValue={type}><option value="">{t("All")}</option><option value="subcontractor">{t("Subcontractors")}</option><option value="supplier">{t("Suppliers")}</option></select></label>
        <label className="compact-field">{t("Applications")}<select name="application" defaultValue={application}><option value="">{t("Any")}</option><option value="pending">{t("Waiting for review")}</option><option value="rejected">{t("Rejected")}</option></select></label>
        <button className="button secondary">{t("Apply")}</button>
        {filtered && <Link href="/admin/vendors" className="button ghost">{t("Clear")}</Link>}
      </form>
      {data.length ? <DataTable label={t("Subcontractors and suppliers")}><thead><tr><th>{t("Name")}</th><th>{t("Trade")}</th><th>{t("Contact")}</th><th>{t("Status")}</th></tr></thead>
        <tbody>{data.map((vendor) => <tr key={vendor.id}>
          <th scope="row"><Link href={`/admin/vendors/${vendor.id}`}>{vendor.name}</Link><div><small>{t(vendorTypeLabels[vendor.type])}</small></div></th>
          <td>{vendor.trade ?? <span className="muted">—</span>}</td>
          <td>{vendor.contact_name ?? vendor.email ?? vendor.phone ?? <span className="muted">—</span>}</td>
          <td>{vendor.application_status === "pending" ? <span className="pill pill-draft">{t("Applied")}</span>
            : !vendor.active ? <span className="pill pill-closed">{t("Inactive")}</span>
            : vendor.insurance_warning ? <span className={`pill ${vendor.insurance_warning === "expiring" ? "pill-awaiting" : "pill-lost"}`}>{t(insuranceLabels[vendor.insurance_warning])}</span>
            : <span className="pill pill-won">{t("Active")}</span>}
            {vendor.open_orders ? <div><small>{vendor.open_orders === 1 ? t("{open_orders} open order", { open_orders: vendor.open_orders }) : t("{open_orders} open orders", { open_orders: vendor.open_orders })}</small></div> : null}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><HardHat size={28} aria-hidden="true" /><h3>{filtered ? t("No vendors match") : t("No vendors yet")}</h3><p>{filtered ? t("Try another search or type.") : t("Add the subcontractors and suppliers you work with.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Vendor pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
