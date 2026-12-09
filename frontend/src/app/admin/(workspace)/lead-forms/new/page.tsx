import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { LeadFormEditor } from "@/components/lead-forms/lead-form-editor";
import { crmApi, requireAdmin } from "@/lib/api";
import { leadCatalog } from "@/lib/leads-server";
import type { StaffMember } from "@/lib/crm";
import type { LeadFormRecord, LeadFormsMeta } from "@/lib/lead-forms";

export const metadata = { title: "New lead form" };

export default async function NewLeadForm() {
  await requireAdmin();
  const [forms, catalog, staff] = await Promise.all([
    crmApi<{ data: LeadFormRecord[]; meta: LeadFormsMeta }>("/lead-forms"),
    leadCatalog(),
    crmApi<{ data: StaffMember[] }>("/staff"),
  ]);
  return <>
    <Link className="back-link" href="/admin/lead-forms"><ArrowLeft size={16} /> Back to lead forms</Link>
    <div className="page-heading"><div><h1>New lead form</h1><p>Choose where the leads come from and where they go. A website form gets a link and embed code after saving.</p></div></div>
    <Panel className="lead-form"><LeadFormEditor options={forms.meta.fields} catalog={catalog} staff={staff.data} /></Panel>
  </>;
}
