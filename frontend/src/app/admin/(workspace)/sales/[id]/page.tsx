import { CustomerViews } from "@/components/views/customer-views";
import { RecordHistory } from "@/components/history/record-history";
import { RecordTags } from "@/components/tags/record-tags";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { RecordFiles } from "@/components/record-files";
import { buttonClass } from "@/components/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ApplyCreditPanel } from "@/components/sales/apply-credit";
import { PaymentsPanel } from "@/components/sales/payments";
import { PdfButton } from "@/components/sales/pdf-button";
import { SalesControls, SalesForm } from "@/components/sales/sales-form";
import { SalesDetail, SalesFacts, StatusPills } from "@/components/sales/sales-view";
import { ApiError, crmApi, getT, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { salesLabels, type SalesDocument, type SalesSettings } from "@/lib/sales";

const notices: Record<string, string> = { stopped: "This invoice won't repeat any more." };

export default async function SalesDocumentDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; history?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const [{ id }, { saved, history }] = await Promise.all([params, searchParams]);
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: SalesDocument }>(`/sales/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/sales" className="back-link no-print">{t("Back to sales")}</Link>
    <div className="page-heading sales-heading">
      <div><p className="eyebrow">{t(salesLabels[data.kind])} {data.number}</p><h1>{data.title}</h1>
        <p>{data.customer && <Link href={`/admin/customers/${data.customer.id}`}>{data.customer.name}</Link>}</p>
        <StatusPills document={data} /></div>
      <div className="heading-actions"><PdfButton href={`/document-pdf/staff/${data.id}`} />{data.status !== "draft" && <PrintButton label={t("Print")} />}
        {data.public_path && <a className={buttonClass()} href={data.public_path} target="_blank" rel="noopener noreferrer">{t("Customer link")}<span className="visually-hidden"> {t("(opens the page customers see without signing in)")}</span></a>}</div>
    </div>
    {saved && notices[saved] && <p className="notice success no-print" role="status">{t(notices[saved])}</p>}
    {data.status !== "draft" && <CustomerViews type={data.kind} id={data.id} />}
    <SalesFacts document={data} />
    {(data.source || data.converted_invoice) && <p className="notice info no-print">
      {data.source && <>{data.source.kind === "estimate" ? t("Created from estimate") : t("Created from recurring invoice")} <Link href={`/admin/sales/${data.source.id}`}>{data.source.number}</Link>. </>}
      {data.converted_invoice && <>{t("Converted to invoice")} <Link href={`/admin/sales/${data.converted_invoice.id}`}>{data.converted_invoice.number}</Link>.</>}
    </p>}
    <SalesDetail document={data} />
    <RecordTags type={data.kind} id={data.id} />
    <CustomFields type={data.kind} id={data.id} />
    <RecordFiles type="sales-document" id={data.id} shareable editable={editable} />
    {data.kind === "invoice" && data.status === "published" && <PaymentsPanel document={data} editable={editable} />}
    {editable && data.kind === "credit_note" && data.status === "published" && data.customer && <div className="no-print"><ApplyCreditPanel credit={data}
      invoices={(await crmApi<Page<SalesDocument>>(`/sales/documents?kind=invoice&payment=due&customer=${data.customer.id}`)).data} /></div>}
    {editable && <div className="no-print"><SalesControls key={data.revision} document={data} /></div>}
    <RecordHistory type={data.kind} id={data.id} page={history} href={`/admin/sales/${data.id}`} />
    {editable && data.status === "draft" && <div className="no-print"><SalesForm key={data.revision} document={data}
      taxes={(await crmApi<{ data: SalesSettings }>("/sales/settings")).data.taxes} /></div>}
  </>;
}
