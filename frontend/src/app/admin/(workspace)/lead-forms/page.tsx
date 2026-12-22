import Link from "next/link";
import { ArrowLeft, FileInput, Plus } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { formPath, type LeadFormRecord, type LeadFormsMeta } from "@/lib/lead-forms";

export const generateMetadata = translatedTitle("Lead forms");

export default async function LeadForms() {
  const t = await getT();
  await requireAdmin();
  const { data } = await crmApi<{ data: LeadFormRecord[]; meta: LeadFormsMeta }>("/lead-forms");
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <div className="page-heading"><div><h1>{t("Lead forms")}</h1><p>{t("Public forms for your website and Facebook lead ads. Each submission becomes a lead with the status, source and assignee you choose.")}</p></div>
      <Link className={buttonClass({ variant: "primary" })} href="/admin/lead-forms/new"><Plus size={16} /> {t("New form")}</Link></div>
    <Panel>
      {data.length ? <DataTable label={t("Lead forms")}>
        <thead><tr><th scope="col">{t("Form")}</th><th scope="col">{t("State")}</th><th scope="col">{t("Leads received")}</th><th scope="col">{t("Assigned to")}</th><th scope="col">{t("Comes from")}</th></tr></thead>
        <tbody>{data.map((form) => <tr key={form.id}>
          <th scope="row"><Link href={`/admin/lead-forms/${form.id}`}>{form.name}</Link></th>
          <td><span className={`pill ${form.is_active ? "pill-open" : "pill-closed"}`}>{form.is_active ? t("Live") : t("Paused")}</span></td>
          <td>{form.submissions}</td>
          <td>{form.assignees.map(({ name }) => name).join(", ") || t("Nobody")}</td>
          <td>{form.channel === "facebook" ? form.facebook_form_id ? t("Facebook lead ads (form {facebook_form_id})", { facebook_form_id: form.facebook_form_id }) : t("Facebook lead ads") : <a href={formPath(form.key)} target="_blank" rel="noreferrer">{t("Open form")}</a>}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><FileInput size={23} /><h2>{t("No lead forms yet")}</h2><p>{t("Create one, then link to it or embed it on your website.")}</p></div>}
    </Panel>
  </>;
}
