import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { LeadFormEditor } from "@/components/lead-forms/lead-form-editor";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { leadCatalog } from "@/lib/leads-server";
import type { StaffMember } from "@/lib/crm";
import type { LeadFormRecord, LeadFormsMeta } from "@/lib/lead-forms";

export const generateMetadata = translatedTitle("New lead form");

export default async function NewLeadForm() {
  const t = await getT();
  await requireAdmin();
  const [forms, catalog, staff] = await Promise.all([
    crmApi<{ data: LeadFormRecord[]; meta: LeadFormsMeta }>("/lead-forms"),
    leadCatalog(),
    crmApi<{ data: StaffMember[] }>("/staff"),
  ]);
  return <>
    <Link className="back-link" href="/admin/lead-forms"><ArrowLeft size={16} /> {t("Back to lead forms")}</Link>
    <div className="page-heading"><div><h1>{t("New lead form")}</h1><p>{t("Choose where the leads come from and where they go. A website form gets a link and embed code after saving.")}</p></div></div>
    <Panel className="lead-form"><LeadFormEditor options={forms.meta.fields} catalog={catalog} staff={staff.data} /></Panel>
  </>;
}
