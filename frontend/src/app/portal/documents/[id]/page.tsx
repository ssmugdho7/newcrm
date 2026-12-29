import { RecordOpened } from "@/components/views/record-opened";
import { PortalCustomFields } from "@/components/custom-fields/custom-fields";
import { SignForm } from "@/components/agreements/sign-form";
import { PayOnline, type PaymentOptions } from "@/components/sales/pay-online";
import { Later } from "@/platform/later";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { PrintButton } from "@/components/print-button";
import { PaymentsPanel } from "@/components/sales/payments";
import { PdfButton } from "@/components/sales/pdf-button";
import { SalesDetail, SalesFacts, StatusPills } from "@/components/sales/sales-view";
import { ApiError, crmApi, early, getT, requirePortal } from "@/lib/api";
import { answerPortalEstimate } from "@/lib/sales-actions";
import { salesLabels, type SalesDocument } from "@/lib/sales";

export default async function CustomerDocument({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ordered?: string }> }) {
  const user = await requirePortal("invoices", "estimates");
  const t = await getT();
  const { id } = await params;
  const ordered = (await searchParams).ordered === "1";
  if (!/^\d{1,15}$/.test(id)) notFound();
  early(`/portal/documents/${id}`, `/portal/documents/${id}/payment`);
  const { data } = await crmApi<{ data: SalesDocument }>(`/portal/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <><RecordOpened kind={data.kind} id={data.id} /><Link href="/portal/documents" className="back-link no-print">{t("Back to documents")}</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{t(salesLabels[data.kind])} {data.number}</p><h1>{data.title}</h1><StatusPills document={data} customer /></div><div className="heading-actions"><PdfButton href={`/document-pdf/portal/${data.id}`} variant="primary" /><PrintButton label={t("Print")} /></div></div>
    {ordered && <p className="notice success" role="status">{t("Thank you. Your order is in, and this is its invoice. Pay below now or later, and we'll contact you to schedule the work.")}</p>}
    <SalesFacts document={data} />
    <SalesDetail document={data} />
    {data.can_answer && <div className="no-print"><SignForm kind="estimate" askEmail={false} defaultName={user.name} action={answerPortalEstimate.bind(null, data.id)} version={String(data.revision)} /></div>}
    {data.expired && !data.answer && <p className="notice info">{t("This estimate has expired. Ask us for a new one.")}</p>}
    <Later waiting={<></>}><PortalCustomFields type={data.kind} id={data.id} /></Later>
    {data.kind === "invoice" && data.status === "published" && <Later rows={2}><Pay id={data.id} /></Later>}
    {data.kind === "invoice" && data.status === "published" && (data.payments?.length ?? 0) > 0 && <PaymentsPanel document={data} editable={false} />}
  </>;
}

async function Pay({ id }: { id: number }) {
  const options = await crmApi<{ data: PaymentOptions }>(`/portal/documents/${id}/payment`).then((r) => r.data).catch(() => null);
  return options?.enabled ? <PayOnline target={{ area: "portal", id }} options={options} /> : null;
}
