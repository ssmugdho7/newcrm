import { RecordOpened } from "@/components/views/record-opened";
import { PortalCustomFields } from "@/components/custom-fields/custom-fields";
import { PayOnline, type PaymentOptions } from "@/components/sales/pay-online";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PaymentsPanel } from "@/components/sales/payments";
import { PdfButton } from "@/components/sales/pdf-button";
import { SalesDetail, SalesFacts, StatusPills } from "@/components/sales/sales-view";
import { ApiError, crmApi, getT, requirePortal } from "@/lib/api";
import { salesLabels, type SalesDocument } from "@/lib/sales";

export default async function CustomerDocument({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ordered?: string }> }) {
  await requirePortal("invoices", "estimates");
  const t = await getT();
  const { id } = await params;
  const ordered = (await searchParams).ordered === "1";
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: SalesDocument }>(`/portal/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const payment = data.kind === "invoice" && data.status === "published"
    ? await crmApi<{ data: PaymentOptions }>(`/portal/documents/${id}/payment`).then((r) => r.data).catch(() => null) : null;
  return <><RecordOpened kind={data.kind} id={data.id} /><Link href="/portal/documents" className="back-link no-print">{t("Back to documents")}</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{t(salesLabels[data.kind])} {data.number}</p><h1>{data.title}</h1><StatusPills document={data} t={t} /></div><div className="heading-actions"><PdfButton href={`/document-pdf/portal/${data.id}`} variant="primary" t={t} /><PrintButton label="Print" /></div></div>
    {ordered && <p className="notice success" role="status">{t("Thank you. Your order is in, and this is its invoice. Pay below now or later, and we'll contact you to schedule the work.")}</p>}
    <SalesFacts document={data} t={t} />
    <SalesDetail document={data} t={t} />
    <PortalCustomFields type={data.kind} id={data.id} t={t} />
    {payment?.enabled && <PayOnline target={{ area: "portal", id: data.id }} options={payment} />}
    {data.kind === "invoice" && data.status === "published" && (data.payments?.length ?? 0) > 0 && <PaymentsPanel document={data} editable={false} />}
  </>;
}
