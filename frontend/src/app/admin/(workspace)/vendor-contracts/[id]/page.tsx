import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui";
import { VendorContractActions, VendorContractForm } from "@/components/purchasing/vendor-contract-forms";
import { VendorContractBody } from "@/components/purchasing/vendor-contract-view";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";
import { vendorContractStatuses, vendorContractTone, type VendorContract, type VendorContractOptions } from "@/lib/vendor-contracts";

export const metadata = { title: "Subcontract" };

export default async function VendorContractPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("purchasing.view");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data: contract } = await crmApi<{ data: VendorContract }>(`/vendor-contracts/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const manage = can(user, "purchasing.manage");
  const options = manage && contract.status === "draft" ? (await crmApi<{ data: VendorContractOptions }>("/vendor-contracts/options")).data : undefined;
  return <>
    <Link href="/admin/vendor-contracts" className="back-link">Back to subcontracts</Link>
    <div className="page-heading"><div><p className="eyebrow">Subcontract {contract.number}</p><h1>{contract.title}</h1>
      <p><span className={`pill ${vendorContractTone[contract.status]}`}>{vendorContractStatuses[contract.status]}</span></p>
      <p>{contract.vendor && <>With <Link href={`/admin/vendors/${contract.vendor.id}`}>{contract.vendor.name}</Link></>}
        {contract.project && <> · <Link href={`/admin/projects/${contract.project.id}`}>{contract.project.name}</Link></>}</p></div></div>
    <div className="task-layout">
      <div className="task-main">
        {contract.status === "draft" && manage ? <Panel><h2>Draft</h2><VendorContractForm contract={contract} options={options} /></Panel>
          : <VendorContractBody contract={contract} vendorLabel={contract.vendor?.name ?? "Subcontractor"} />}
        {contract.status === "declined" && <p className="notice info">Declined{contract.declined_at && <> on {formatDay(contract.declined_at.slice(0, 10))}</>}.</p>}
      </div>
      <aside className="task-side">
        <section className="panel task-facts" aria-label="Contract details"><dl>
          {contract.sent_at && <div><dt>Sent</dt><dd>{formatDay(contract.sent_at.slice(0, 10))}</dd></div>}
          {contract.last_emailed_at && <div><dt>Emailed</dt><dd>{formatDay(contract.last_emailed_at.slice(0, 10))}</dd></div>}
          {contract.created_by && <div><dt>Written by</dt><dd>{contract.created_by.name}</dd></div>}
          <div><dt>Subcontractor signature</dt><dd>{contract.vendor_signed_at ? formatDay(contract.vendor_signed_at.slice(0, 10)) : "Not yet"}</dd></div>
          <div><dt>Company signature</dt><dd>{contract.company_signed_at ? formatDay(contract.company_signed_at.slice(0, 10)) : "Not yet"}</dd></div>
        </dl></section>
        {manage && <section className="panel"><VendorContractActions contract={contract} /></section>}
      </aside>
    </div>
  </>;
}
