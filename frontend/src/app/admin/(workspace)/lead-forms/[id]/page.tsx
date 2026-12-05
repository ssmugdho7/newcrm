import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { LeadFormEditor } from "@/components/lead-forms/lead-form-editor";
import { crmApi, requireAdmin } from "@/lib/api";
import { leadCatalog } from "@/lib/leads-server";
import { deleteLeadForm } from "@/lib/lead-form-actions";
import { formPath, formRecordId, type FieldOption, type LeadFormRecord } from "@/lib/lead-forms";
import type { StaffMember } from "@/lib/crm";

export const metadata = { title: "Lead form" };

export default async function EditLeadForm({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = formRecordId((await params).id);
  if (id === null) notFound();
  const [forms, catalog, staff] = await Promise.all([
    crmApi<{ data: LeadFormRecord[]; meta: { fields: FieldOption[] } }>("/lead-forms"),
    leadCatalog(),
    crmApi<{ data: StaffMember[] }>("/staff"),
  ]);
  const form = forms.data.find((item) => item.id === id);
  if (!form) notFound();
  const request = await headers();
  const host = request.get("x-forwarded-host") ?? request.get("host") ?? "";
  const protocol = request.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const link = `${protocol}://${host}${formPath(form.key)}`;
  const embed = `<iframe src="${link}?embed=1" title="${form.name.replace(/"/g, "&quot;")}" style="width:100%;min-height:640px;border:0"></iframe>`;
  return <>
    <Link className="back-link" href="/admin/lead-forms"><ArrowLeft size={16} /> Back to lead forms</Link>
    <div className="page-heading"><div><h1>{form.name}</h1><p>{form.submissions} {form.submissions === 1 ? "lead" : "leads"} received{form.is_active ? "" : " · Paused"}</p></div></div>
    <Panel className="lead-form" aria-labelledby="share-heading">
      <h2 id="share-heading">Share or embed</h2>
      <label className="field">Public link<input readOnly value={link} /></label>
      <label className="field">Embed code for your website<textarea readOnly rows={3} value={embed} /></label>
      <p className="field-hint"><a href={formPath(form.key)} target="_blank" rel="noreferrer">Open the form</a> to test it. Test submissions create real leads.</p>
    </Panel>
    <Panel className="lead-form"><LeadFormEditor form={form} options={forms.meta.fields} catalog={catalog} staff={staff.data} /></Panel>
    <div><DeleteDialog label="Delete form" title="Delete this lead form?" description="Its link and embed stop working right away. Leads it already brought in stay." action={deleteLeadForm.bind(null, form.id)} quiet /></div>
  </>;
}
