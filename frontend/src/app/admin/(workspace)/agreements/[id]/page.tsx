import { CustomerViews } from "@/components/views/customer-views";
import { RecordTags } from "@/components/tags/record-tags";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { can } from "@/lib/crm";
import { RecordFiles } from "@/components/record-files";
import Link from "next/link";
import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { AgreementControls, AgreementForm } from "@/components/agreements/agreement-form";
import { AgreementBody, AgreementStatusPill } from "@/components/agreements/agreement-view";
import { PrintButton } from "@/components/print-button";
import { PdfButton } from "@/components/sales/pdf-button";
import { buttonClass } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission } from "@/lib/api";
import { agreementKinds, type Agreement, type AgreementComment } from "@/lib/agreements";
import { AgreementComments } from "@/components/agreements/agreement-comments";
import { addAgreementComment } from "@/lib/agreement-actions";

export default async function AgreementDetail({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: Agreement }>(`/agreements/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const { data: comments } = await crmApi<{ data: AgreementComment[] }>(`/agreements/${data.id}/comments`);
  const party = data.customer ? <Link href={`/admin/customers/${data.customer.id}`}>{data.customer.name}</Link> : data.lead ? <><Link href={`/admin/leads/${data.lead.id}`}>{data.lead.name}</Link> {t("(lead)")}</> : null;
  return <>
    <Link href="/admin/agreements" className="back-link no-print">{t("Back to contracts and proposals")}</Link>
    <div className="page-heading sales-heading">
      <div><p className="eyebrow">{t(agreementKinds[data.kind])} {data.number}</p><h1>{data.title}</h1><p>{party}</p><AgreementStatusPill agreement={data} /></div>
      <PdfButton href={`/agreement-pdf/staff/${data.id}`} />
      {data.status !== "draft" && <PrintButton label={t("Print")} />}
      {editable && <Link className={buttonClass()} href={`/admin/agreements/new?kind=${data.kind}${data.customer ? `&customer=${data.customer.id}` : ""}`}><Plus size={16} aria-hidden="true" />{t("New {kind}", { kind: data.kind })}</Link>}
      {data.public_path && <a className={buttonClass()} href={data.public_path} target="_blank" rel="noopener noreferrer">{t("Signing link")}<span className="visually-hidden"> {t("(opens the page the customer sees without signing in)")}</span></a>}
    </div>
    {data.status !== "draft" && <CustomerViews type={data.kind} id={data.id} />}
    <AgreementBody agreement={data} />
    <RecordTags type={data.kind} id={data.id} />
    <CustomFields type={data.kind} id={data.id} />
    <RecordFiles type="agreement" id={data.id} shareable={Boolean(data.customer)} editable={editable} />
    <AgreementComments comments={comments} audience="staff" action={editable ? addAgreementComment.bind(null, data.id) : undefined} removableFrom={editable ? data.id : undefined} />
    {data.created_by && <p className="field-hint">{t("Written by {created_by}.", { created_by: data.created_by })}</p>}
    {editable && <div className="no-print"><AgreementControls key={data.revision} agreement={data} admin={user.role === "admin"} /></div>}
    {editable && data.status === "draft" && <div className="no-print"><AgreementForm key={data.revision} kind={data.kind} agreement={data} /></div>}
  </>;
}
