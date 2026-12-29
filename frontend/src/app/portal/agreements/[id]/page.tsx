import { RecordOpened } from "@/components/views/record-opened";
import { PortalCustomFields } from "@/components/custom-fields/custom-fields";
import { Later } from "@/platform/later";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { AgreementBody, AgreementExhibits } from "@/components/agreements/agreement-view";
import { AgreementStatusPill } from "@/components/agreements/status-pill";
import { SignForm } from "@/components/agreements/sign-form";
import { PrintButton } from "@/components/print-button";
import { PdfButton } from "@/components/sales/pdf-button";
import { ApiError, crmApi, early, getT, requirePortal } from "@/lib/api";
import { addPortalAgreementComment, answerPortalAgreement } from "@/lib/agreement-actions";
import { AgreementComments } from "@/components/agreements/agreement-comments";
import { agreementKinds, type Agreement, type AgreementComment } from "@/lib/agreements";

export default async function PortalAgreement({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePortal("contracts", "proposals");
  const t = await getT();
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  early(`/portal/agreements/${id}`, `/portal/agreements/${Number(id)}/comments`);
  const { data } = await crmApi<{ data: Agreement }>(`/portal/agreements/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) notFound();
    throw error;
  });
  const { data: comments } = await crmApi<{ data: AgreementComment[] }>(`/portal/agreements/${data.id}/comments`);
  return <>
    <RecordOpened kind={data.kind} id={data.id} />
    <Link href="/portal/agreements" className="back-link no-print">{t("Back to agreements")}</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{t(agreementKinds[data.kind])} {data.number}</p><h1>{data.title}</h1><AgreementStatusPill agreement={data} /></div><div className="heading-actions"><PdfButton href={`/agreement-pdf/portal/${data.id}`} variant="primary" /><PrintButton label={t("Print")} /></div></div>
    <AgreementBody agreement={data} />
    <AgreementExhibits agreement={data} base={`/agreement-file/portal/${data.id}`} />
    <Later waiting={<></>}><PortalCustomFields type={data.kind} id={data.id} /></Later>
    {data.can_answer && <div className="no-print"><SignForm kind={data.kind} askInitials={data.asks_initials} version={data.version} askEmail={false} defaultName={user.name} action={answerPortalAgreement.bind(null, data.id)} /></div>}
    {(data.allow_comments !== false || comments.length > 0) && <AgreementComments comments={comments} audience="customer" action={data.allow_comments === false ? undefined : addPortalAgreementComment.bind(null, data.id)} />}
  </>;
}
