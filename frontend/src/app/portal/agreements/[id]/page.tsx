import { PortalCustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AgreementBody, AgreementStatusPill } from "@/components/agreements/agreement-view";
import { SignForm } from "@/components/agreements/sign-form";
import { PrintButton } from "@/components/print-button";
import { ApiError, crmApi, requirePortal } from "@/lib/api";
import { answerPortalAgreement } from "@/lib/agreement-actions";
import { agreementKinds, type Agreement } from "@/lib/agreements";

export default async function PortalAgreement({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePortal("contracts", "proposals");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: Agreement }>(`/portal/agreements/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) notFound();
    throw error;
  });
  return <>
    <Link href="/portal/agreements" className="back-link no-print">Back to agreements</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{agreementKinds[data.kind]} {data.number}</p><h1>{data.title}</h1><AgreementStatusPill agreement={data} /></div><PrintButton /></div>
    <AgreementBody agreement={data} />
    <PortalCustomFields type={data.kind} id={data.id} />
    {data.can_answer && <div className="no-print"><SignForm kind={data.kind} askEmail={false} defaultName={user.name} action={answerPortalAgreement.bind(null, data.id)} /></div>}
  </>;
}
