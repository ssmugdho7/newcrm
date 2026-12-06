import Link from "next/link";
import { FileSignature, Plus } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { vendorContractStatuses, vendorContractTone, type VendorContractSummary } from "@/lib/vendor-contracts";

export const metadata = { title: "Subcontracts" };
const notices: Record<string, string> = { deleted: "Contract deleted." };

export default async function VendorContracts({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("purchasing.view");
  const raw = await searchParams;
  const status = raw.status && raw.status in vendorContractStatuses ? raw.status : "";
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ status }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Page<VendorContractSummary>>(`/vendor-contracts?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/vendor-contracts?${new URLSearchParams({ ...filters, page: String(next) })}`;
  return <>
    <div className="page-heading"><div><h1>Subcontracts</h1><p>Contracts with subcontractors, signed online through a private link.</p></div>
      <div className="form-actions"><Link href="/admin/vendor-contracts/templates" className={buttonClass()}>Templates</Link>
        {can(user, "purchasing.manage") && <Link href="/admin/vendor-contracts/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />New subcontract</Link>}</div></div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{notices[raw.saved]}</p>}
    <Panel>
      <form className="filter-bar" action="/admin/vendor-contracts">
        <label className="compact-field">Status<select name="status" defaultValue={status}><option value="">All</option>{Object.entries(vendorContractStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="button secondary">Apply</button>
        {status && <Link href="/admin/vendor-contracts" className="button ghost">Clear</Link>}
      </form>
      {data.length ? <DataTable label="Subcontracts"><thead><tr><th>Contract</th><th>Vendor</th><th>Status</th><th>Term</th><th className="numeric">Value</th></tr></thead>
        <tbody>{data.map((contract) => <tr key={contract.id}>
          <th scope="row"><Link href={`/admin/vendor-contracts/${contract.id}`}>{contract.title}</Link><div><small>{contract.number}{contract.project ? ` · ${contract.project.name}` : ""}</small></div></th>
          <td>{contract.vendor ? <Link href={`/admin/vendors/${contract.vendor.id}`}>{contract.vendor.name}</Link> : <span className="muted">—</span>}</td>
          <td><span className={`pill ${vendorContractTone[contract.status]}`}>{vendorContractStatuses[contract.status]}</span>
            {contract.status === "signed" && !contract.company_signed_at && <div><small className="muted">Needs countersigning</small></div>}</td>
          <td>{contract.starts_on || contract.ends_on ? `${contract.starts_on ? formatDay(contract.starts_on) : "…"} – ${contract.ends_on ? formatDay(contract.ends_on) : "…"}` : <span className="muted">—</span>}</td>
          <td className="numeric">{contract.value_cents ? usd(contract.value_cents) : <span className="muted">—</span>}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><FileSignature size={28} aria-hidden="true" /><h3>{status ? "No contracts match" : "No subcontracts yet"}</h3><p>{status ? "Try another status." : "Write a contract for a subcontractor and send it for signature."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Contract pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
