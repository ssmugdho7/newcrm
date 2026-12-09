import Link from "next/link";
import { ArrowLeft, FileInput, Plus } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requireAdmin } from "@/lib/api";
import { formPath, type LeadFormRecord, type LeadFormsMeta } from "@/lib/lead-forms";

export const metadata = { title: "Lead forms" };

export default async function LeadForms() {
  await requireAdmin();
  const { data } = await crmApi<{ data: LeadFormRecord[]; meta: LeadFormsMeta }>("/lead-forms");
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> Back to leads</Link>
    <div className="page-heading"><div><h1>Lead forms</h1><p>Public forms for your website and Facebook lead ads. Each submission becomes a lead with the status, source and assignee you choose.</p></div>
      <Link className={buttonClass({ variant: "primary" })} href="/admin/lead-forms/new"><Plus size={16} /> New form</Link></div>
    <Panel>
      {data.length ? <DataTable label="Lead forms">
        <thead><tr><th scope="col">Form</th><th scope="col">State</th><th scope="col">Leads received</th><th scope="col">Assigned to</th><th scope="col">Comes from</th></tr></thead>
        <tbody>{data.map((form) => <tr key={form.id}>
          <th scope="row"><Link href={`/admin/lead-forms/${form.id}`}>{form.name}</Link></th>
          <td><span className={`pill ${form.is_active ? "pill-open" : "pill-closed"}`}>{form.is_active ? "Live" : "Paused"}</span></td>
          <td>{form.submissions}</td>
          <td>{form.assigned_name ?? "Nobody"}</td>
          <td>{form.channel === "facebook" ? `Facebook lead ads${form.facebook_form_id ? ` (form ${form.facebook_form_id})` : ""}` : <a href={formPath(form.key)} target="_blank" rel="noreferrer">Open form</a>}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><FileInput size={23} /><h2>No lead forms yet</h2><p>Create one, then link to it or embed it on your website.</p></div>}
    </Panel>
  </>;
}
