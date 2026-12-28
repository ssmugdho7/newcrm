import { RecordOpened } from "@/components/views/record-opened";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { PrintButton } from "@/components/print-button";
import { PdfButton } from "@/components/sales/pdf-button";
import { buttonClass } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { addPublicAgreementComment, answerPublicAgreement } from "@/lib/agreement-actions";
import { AgreementComments } from "./agreement-comments";
import { agreementKinds, type Agreement, type AgreementComment, type AgreementKind } from "@/lib/agreements";
import { AgreementBody, AgreementExhibits } from "./agreement-view";
import { AgreementStatusPill } from "./status-pill";
import { SignForm } from "./sign-form";

export const publicAgreementMetadata = { title: "Your agreement", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** The sign-in free page behind emailed links, the same /contract/{id}/{hash} shape the legacy CRM used. */
export async function PublicAgreement({ kind, params }: { kind: AgreementKind; params: Promise<{ id: string; hash: string }> }) {
  const { id, hash } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^[A-Za-z0-9]{8,64}$/.test(hash)) notFound();
  const { data } = await crmApi<{ data: Agreement }>(`/public/agreements/${kind}/${id}/${hash}`, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  const { data: comments } = await crmApi<{ data: AgreementComment[] }>(`/public/agreements/${kind}/${id}/${hash}/comments`, { authenticated: false }).catch(() => ({ data: [] as AgreementComment[] }));
  return <div className="portal"><RecordOpened kind={data.kind} id={data.id} hash={hash} />
    <header className="portal-header no-print"><Brand /><div className="portal-header-actions"><Link className={buttonClass({ size: "compact" })} href="/sign-in">Customer sign in</Link></div></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading sales-heading"><div><p className="eyebrow">{agreementKinds[data.kind]} {data.number}</p><h1>{data.title}</h1><AgreementStatusPill agreement={data} />
        {data.customer && <p>For {data.customer.name}</p>}</div><div className="heading-actions"><PdfButton href={`/agreement-pdf/link/${kind}/${id}/${hash}`} variant="primary" /><PrintButton label="Print" /></div></div>
      <AgreementBody agreement={data} />
      <AgreementExhibits agreement={data} base={`/agreement-file/link/${kind}/${id}/${hash}`} />
      {data.can_answer && <div className="no-print"><SignForm kind={data.kind} askInitials={data.asks_initials} version={data.version} askEmail action={answerPublicAgreement.bind(null, data.kind, data.id, hash)} /></div>}
      {(data.allow_comments !== false || comments.length > 0) && <AgreementComments comments={comments} audience="customer" askName action={data.allow_comments === false ? undefined : addPublicAgreementComment.bind(null, data.kind, data.id, hash)} />}
    </main>
  </div>;
}
