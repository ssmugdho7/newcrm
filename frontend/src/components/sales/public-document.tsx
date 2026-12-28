import { RecordOpened } from "@/components/views/record-opened";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { PrintButton } from "@/components/print-button";
import { SignForm } from "@/components/agreements/sign-form";
import { PayOnline, type PaymentOptions } from "@/components/sales/pay-online";
import { PaymentsPanel } from "@/components/sales/payments";
import { PdfButton } from "@/components/sales/pdf-button";
import { SalesDetail, SalesFacts, StatusPills } from "@/components/sales/sales-view";
import { buttonClass } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { answerPublicEstimate } from "@/lib/sales-actions";
import { salesLabels, type SalesDocument } from "@/lib/sales";

export const publicDocumentMetadata = { title: "Your document", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/**
 * The sign-in free page behind document links in customer emails. Legacy CRM emails used the same
 * /invoice/{id}/{hash} and /estimate/{id}/{hash} shape, so those links keep working after the move.
 */
export async function PublicDocument({ kind, params }: { kind: "invoice" | "estimate"; params: Promise<{ id: string; hash: string }> }) {
  const { id, hash } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^[A-Za-z0-9]{8,64}$/.test(hash)) notFound();
  const { data } = await crmApi<{ data: SalesDocument }>(`/public/documents/${kind}/${id}/${hash}`, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  const payment = kind === "invoice" && data.status === "published"
    ? await crmApi<{ data: PaymentOptions }>(`/public/documents/invoice/${id}/${hash}/payment`, { authenticated: false }).then((r) => r.data).catch(() => null) : null;
  return <div className="portal"><RecordOpened kind={data.kind} id={data.id} hash={hash} />
    <header className="portal-header no-print"><Brand /><div className="portal-header-actions"><Link className={buttonClass({ size: "compact" })} href="/sign-in">Customer sign in</Link></div></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading sales-heading"><div><p className="eyebrow">{salesLabels[data.kind]} {data.number}</p><h1>{data.title}</h1><StatusPills document={data} customer />
        {data.customer && <p>For {data.customer.name}</p>}</div>
        <div className="heading-actions"><PdfButton href={`/document-pdf/link/${kind}/${id}/${hash}`} variant="primary" /><PrintButton label="Print" /></div></div>
      <SalesFacts document={data} />
      <SalesDetail document={data} />
      {data.can_answer && <div className="no-print"><SignForm kind="estimate" askEmail action={answerPublicEstimate.bind(null, data.id, hash)} defaultName="" version={String(data.revision)} /></div>}
      {data.expired && !data.answer && <p className="notice info">This estimate has expired. Ask us for a new one.</p>}
      {payment?.enabled && <PayOnline target={{ area: "link", id: Number(id), hash }} options={payment} />}
      {data.kind === "invoice" && data.status === "published" && (data.payments?.length ?? 0) > 0 && <PaymentsPanel document={data} editable={false} />}
      <p className="muted no-print">Questions about this {salesLabels[data.kind].toLowerCase()}? Sign in to the customer portal and open a support ticket.</p>
    </main>
  </div>;
}
