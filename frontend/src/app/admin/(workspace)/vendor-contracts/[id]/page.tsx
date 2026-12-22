import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui";
import { VendorContractActions, VendorContractForm } from "@/components/purchasing/vendor-contract-forms";
import { VendorContractBody } from "@/components/purchasing/vendor-contract-view";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";
import { vendorContractStatuses, vendorContractTone, type VendorContract, type VendorContractOptions } from "@/lib/vendor-contracts";

export const generateMetadata = translatedTitle("Subcontract");

export default async function VendorContractPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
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
    <Link href="/admin/vendor-contracts" className="back-link">{t("Back to subcontracts")}</Link>
    <div className="page-heading"><div><p className="eyebrow">{t("Subcontract {number}", { number: contract.number })}</p><h1>{contract.title}</h1>
      <p><span className={`pill ${vendorContractTone[contract.status]}`}>{t(vendorContractStatuses[contract.status])}</span></p>
      <p>{contract.vendor && <>{t("With")} <Link href={`/admin/vendors/${contract.vendor.id}`}>{contract.vendor.name}</Link></>}
        {contract.project && <> · <Link href={`/admin/projects/${contract.project.id}`}>{contract.project.name}</Link></>}</p></div></div>
    <div className="task-layout">
      <div className="task-main">
        {contract.status === "draft" && manage ? <Panel><h2>{t("Draft")}</h2><VendorContractForm contract={contract} options={options} /></Panel>
          : <VendorContractBody contract={contract} vendorLabel={contract.vendor?.name ?? "Subcontractor"} />}
        {contract.status === "declined" && <p className="notice info">{t("Declined")}{contract.declined_at && <> {t("on {date}", { date: formatDay(contract.declined_at.slice(0, 10), undefined, t.locale) })}</>}.</p>}
      </div>
      <aside className="task-side">
        <section className="panel task-facts" aria-label={t("Contract details")}><dl>
          {contract.sent_at && <div><dt>{t("Sent")}</dt><dd>{formatDay(contract.sent_at.slice(0, 10), undefined, t.locale)}</dd></div>}
          {contract.last_emailed_at && <div><dt>{t("Emailed")}</dt><dd>{formatDay(contract.last_emailed_at.slice(0, 10), undefined, t.locale)}</dd></div>}
          {contract.created_by && <div><dt>{t("Written by")}</dt><dd>{contract.created_by.name}</dd></div>}
          <div><dt>{t("Subcontractor signature")}</dt><dd>{contract.vendor_signed_at ? formatDay(contract.vendor_signed_at.slice(0, 10), undefined, t.locale) : t("Not yet")}</dd></div>
          <div><dt>{t("Company signature")}</dt><dd>{contract.company_signed_at ? formatDay(contract.company_signed_at.slice(0, 10), undefined, t.locale) : t("Not yet")}</dd></div>
        </dl></section>
        {manage && <section className="panel"><VendorContractActions contract={contract} /></section>}
      </aside>
    </div>
  </>;
}
