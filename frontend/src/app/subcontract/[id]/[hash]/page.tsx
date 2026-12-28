import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { PrintButton } from "@/components/print-button";
import { SignForm } from "@/components/agreements/sign-form";
import { VendorContractBody } from "@/components/purchasing/vendor-contract-view";
import { ApiError, crmApi } from "@/lib/api";
import { answerVendorContract } from "@/lib/vendor-contract-actions";
import { vendorContractStatuses, vendorContractTone, type PublicVendorContract } from "@/lib/vendor-contracts";

export const metadata = { title: "Your subcontract", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** The signed-out page behind the link sent to a subcontractor. */
export default async function PublicSubcontract({ params }: { params: Promise<{ id: string; hash: string }> }) {
  const { id, hash } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^[A-Za-z0-9]{40}$/.test(hash)) notFound();
  const { data } = await crmApi<{ data: PublicVendorContract }>(`/public/vendor-contracts/${id}/${hash}`, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  return <div className="portal">
    <header className="portal-header no-print"><Brand /></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading sales-heading"><div><p className="eyebrow">Subcontract {data.number}</p><h1>{data.title}</h1>
        <span className={`pill ${vendorContractTone[data.status]}`}>{vendorContractStatuses[data.status]}</span>
        <p>Between {data.company} and {data.vendor ?? "you"}{data.project ? `, for ${data.project}` : ""}</p></div><PrintButton /></div>
      <VendorContractBody contract={data} companyLabel={data.company} vendorLabel={data.vendor ?? "Subcontractor"} />
      {data.status === "declined" && <p className="notice info">You declined this contract.</p>}
      {data.can_answer && <div className="no-print"><SignForm kind="contract" askEmail action={answerVendorContract.bind(null, data.id, hash)} /></div>}
    </main>
  </div>;
}
