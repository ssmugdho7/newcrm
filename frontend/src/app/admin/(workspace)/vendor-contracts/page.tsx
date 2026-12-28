import Link from "@/platform/link";
import { FileSignature, Plus } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { vendorContractStatuses, vendorContractTone, type VendorContractSummary } from "@/lib/vendor-contracts";

export const generateMetadata = translatedTitle("Subcontracts");
const notices: Record<string, string> = { deleted: "Contract deleted." };

export default async function VendorContracts({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  const user = await requirePermission("purchasing.view");
  const raw = await searchParams;
  const status = raw.status && raw.status in vendorContractStatuses ? raw.status : "";
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ status }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Page<VendorContractSummary>>(`/vendor-contracts?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/vendor-contracts?${new URLSearchParams({ ...filters, page: String(next) })}`;
  return <>
    <div className="page-heading"><div><h1>{t("Subcontracts")}</h1><p>{t("Contracts with subcontractors, signed online through a private link.")}</p></div>
      <div className="form-actions"><Link href="/admin/vendor-contracts/templates" className={buttonClass()}>{t("Templates")}</Link>
        {can(user, "purchasing.manage") && <Link href="/admin/vendor-contracts/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New subcontract")}</Link>}</div></div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{t(notices[raw.saved])}</p>}
    <Panel>
      <form className="filter-bar" action="/admin/vendor-contracts">
        <label className="compact-field">{t("Status")}<select name="status" defaultValue={status}><option value="">{t("All")}</option>{Object.entries(vendorContractStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <button className="button secondary">{t("Apply")}</button>
        {status && <Link href="/admin/vendor-contracts" className="button ghost">{t("Clear")}</Link>}
      </form>
      {data.length ? <DataTable label={t("Subcontracts")}><thead><tr><th>{t("Contract")}</th><th>{t("Vendor")}</th><th>{t("Status")}</th><th>{t("Term")}</th><th className="numeric">{t("Value")}</th></tr></thead>
        <tbody>{data.map((contract) => <tr key={contract.id}>
          <th scope="row"><Link href={`/admin/vendor-contracts/${contract.id}`}>{contract.title}</Link><div><small>{contract.number}{contract.project ? ` · ${contract.project.name}` : ""}</small></div></th>
          <td>{contract.vendor ? <Link href={`/admin/vendors/${contract.vendor.id}`}>{contract.vendor.name}</Link> : <span className="muted">—</span>}</td>
          <td><span className={`pill ${vendorContractTone[contract.status]}`}>{t(vendorContractStatuses[contract.status])}</span>
            {contract.status === "signed" && !contract.company_signed_at && <div><small className="muted">{t("Needs countersigning")}</small></div>}</td>
          <td>{contract.starts_on || contract.ends_on ? `${contract.starts_on ? formatDay(contract.starts_on, undefined, t.locale) : "…"} – ${contract.ends_on ? formatDay(contract.ends_on, undefined, t.locale) : "…"}` : <span className="muted">—</span>}</td>
          <td className="numeric">{contract.value_cents ? usd(contract.value_cents) : <span className="muted">—</span>}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><FileSignature size={28} aria-hidden="true" /><h3>{status ? t("No contracts match") : t("No subcontracts yet")}</h3><p>{status ? t("Try another status.") : t("Write a contract for a subcontractor and send it for signature.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Contract pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
