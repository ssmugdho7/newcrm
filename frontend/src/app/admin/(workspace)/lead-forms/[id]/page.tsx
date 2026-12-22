import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { LeadFormEditor } from "@/components/lead-forms/lead-form-editor";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { leadCatalog } from "@/lib/leads-server";
import { deleteLeadForm } from "@/lib/lead-form-actions";
import { formPath, formRecordId, type LeadFormRecord, type LeadFormsMeta } from "@/lib/lead-forms";
import type { StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("Lead form");

export default async function EditLeadForm({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireAdmin();
  const id = formRecordId((await params).id);
  if (id === null) notFound();
  const [forms, catalog, staff] = await Promise.all([
    crmApi<{ data: LeadFormRecord[]; meta: LeadFormsMeta }>("/lead-forms"),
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
    <Link className="back-link" href="/admin/lead-forms"><ArrowLeft size={16} /> {t("Back to lead forms")}</Link>
    <div className="page-heading"><div><h1>{form.name}</h1><p>{form.submissions === 1 ? form.is_active ? t("{submissions} lead received", { submissions: form.submissions }) : `${t("{submissions} lead received", { submissions: form.submissions })} · ${t("Paused")}` : form.is_active ? t("{submissions} leads received", { submissions: form.submissions }) : `${t("{submissions} leads received", { submissions: form.submissions })} · ${t("Paused")}`}</p></div></div>
    {form.channel === "facebook" ? <Panel className="lead-form" aria-labelledby="share-heading">
      <h2 id="share-heading">{t("Connect Facebook")}</h2>
      {forms.meta.facebook.configured
        ? <p className="notice success" role="status">{t("The server has its Facebook keys. New leads arrive within a minute or two of someone sending your ad's form.")}</p>
        : <p className="notice" role="status">{t("Facebook intake is off until an administrator connects Facebook lead ads under")} <Link href="/admin/addons">{t("Add-ons and connections")}</Link>.</p>}
      <label className="field">{t("Callback URL for your Facebook app's Webhooks (Page, leadgen field)")}<input readOnly value={forms.meta.facebook.webhook_url} /></label>
      <p className="field-hint">{t("Then subscribe your Facebook page to the app for the leadgen field. Test with Facebook's Lead Ads Testing Tool: test leads create real leads here.")}</p>
    </Panel> : <Panel className="lead-form" aria-labelledby="share-heading">
      <h2 id="share-heading">{t("Share or embed")}</h2>
      <label className="field">{t("Public link")}<input readOnly value={link} /></label>
      <label className="field">{t("Embed code for your website")}<textarea readOnly rows={3} value={embed} /></label>
      <p className="field-hint"><a href={formPath(form.key)} target="_blank" rel="noreferrer">{t("Open the form")}</a> {t("to test it. Test submissions create real leads.")}</p>
    </Panel>}
    <Panel className="lead-form"><LeadFormEditor form={form} options={forms.meta.fields} catalog={catalog} staff={staff.data} /></Panel>
    <div><DeleteDialog label={t("Delete form")} title={t("Delete this lead form?")} description={t("Its link and embed stop working right away. Leads it already brought in stay.")} action={deleteLeadForm.bind(null, form.id)} quiet /></div>
  </>;
}
