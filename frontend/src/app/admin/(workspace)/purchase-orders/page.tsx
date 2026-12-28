import Link from "@/platform/link";
import { PackageOpen, Plus, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { orderStatusLabels, orderTone, type PurchaseOrder } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Purchase orders");
const notices: Record<string, string> = { deleted: "Order moved to Trash." };

export default async function PurchaseOrders({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  const user = await requirePermission("purchasing.view");
  const raw = await searchParams;
  const status = raw.status && raw.status in orderStatusLabels ? raw.status : "";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ status, q }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Page<PurchaseOrder>>(`/purchase-orders?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/purchase-orders?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>{t("Purchase orders")}</h1><p>{t("Order work and materials, track deliveries and turn received orders into job costs.")}</p></div>
      {can(user, "purchasing.manage") && <Link href="/admin/purchase-orders/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New order")}</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{t(notices[raw.saved])}</p>}
    <Panel>
      <form className="filter-bar" action="/admin/purchase-orders">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search orders")}</span><input name="q" defaultValue={q} placeholder={t("Search order, title or vendor…")} maxLength={100} /></label>
        <label className="compact-field">{t("Status")}<select name="status" defaultValue={status}><option value="">{t("All")}</option>{Object.entries(orderStatusLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <button className="button secondary">{t("Apply")}</button>
        {filtered && <Link href="/admin/purchase-orders" className="button ghost">{t("Clear")}</Link>}
      </form>
      {data.length ? <DataTable label={t("Purchase orders")}><thead><tr><th>{t("Order")}</th><th>{t("Vendor")}</th><th>{t("Status")}</th><th>{t("Expected")}</th><th className="numeric">{t("Total")}</th></tr></thead>
        <tbody>{data.map((order) => <tr key={order.id}>
          <th scope="row"><Link href={`/admin/purchase-orders/${order.id}`}>{order.title}</Link><div><small>{order.number}{order.project ? ` · ${order.project.name}` : ""}</small></div></th>
          <td>{order.vendor?.name ?? <span className="muted">—</span>}</td>
          <td><span className={`pill ${orderTone[order.status]}`}>{t(orderStatusLabels[order.status])}</span>{order.late && <div><small className="field-error">{t("Late")}</small></div>}</td>
          <td>{order.received_on ? t("Received {date}", { date: formatDay(order.received_on, undefined, t.locale) }) : order.expected_on ? formatDay(order.expected_on, undefined, t.locale) : <span className="muted">—</span>}</td>
          <td className="numeric"><strong>{usd(order.total_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><PackageOpen size={28} aria-hidden="true" /><h3>{filtered ? t("No orders match") : t("No purchase orders yet")}</h3><p>{filtered ? t("Try another search or status.") : t("Create an order for a subcontractor or supplier.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Order pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
