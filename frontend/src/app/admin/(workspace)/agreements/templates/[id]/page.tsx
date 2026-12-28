import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Plus } from "lucide-react";
import { DeleteTemplate, TemplateForm } from "@/components/agreements/template-form";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import { agreementBase, templateId, type AgreementTemplate } from "@/lib/agreements";

export const generateMetadata = translatedTitle("Template");

export default async function AgreementTemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; edit?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const id = templateId((await params).id);
  if (id === null) notFound();
  const { done, edit } = await searchParams;
  const { data } = await crmApi<{ data: AgreementTemplate }>(`/agreement-templates/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const manage = can(user, "sales.manage");
  const editing = manage && edit === "1";
  return <>
    <Link href={`/admin/agreements/templates?kind=${data.kind}`} className="back-link">{t("Back to templates")}</Link>
    <div className="page-heading"><div><p className="eyebrow">{data.kind === "contract" ? t("Contract template") : t("Proposal template")}</p><h1>{data.name}</h1>
      {data.updated_by && <p>{t("Last changed by {updated_by}", { updated_by: data.updated_by })}</p>}</div>
      {manage && !editing && <span className="heading-actions">
        <Link href={`/admin/agreements/templates/${data.id}?edit=1`} className={buttonClass()}>{t("Edit")}</Link>
        <Link href={`${agreementBase[data.kind]}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New {kind}", { kind: data.kind })}</Link>
      </span>}</div>
    {done === "saved" && <p className="notice success" role="status">{t("Template saved.")}</p>}
    {editing ? <TemplateForm template={data} kind={data.kind} /> : data.content_format === "html"
      ? <Panel className="agreement-text agreement-html"><div dangerouslySetInnerHTML={{ __html: data.content ?? "" }} /></Panel>
      : <Panel className="agreement-text template-text">{data.content}</Panel>}
    {manage && <div className="form-actions"><DeleteTemplate template={data} /></div>}
  </>;
}
