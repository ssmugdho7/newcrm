import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CreateLeadForm } from "@/components/create-lead-form";
import { crmApi, requireUser } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import { leadCatalog } from "@/lib/leads-server";

export const metadata = { title: "New lead" };

export default async function NewLead() {
  await requireUser("staff");
  const [{ data }, catalog] = await Promise.all([crmApi<{ data: StaffMember[] }>("/staff"), leadCatalog()]);
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> Back to leads</Link>
    <div className="page-heading"><div><h1>New lead</h1><p>Capture an inquiry and give your team someone to follow up with.</p></div></div>
    <CreateLeadForm staff={data} catalog={catalog} />
  </>;
}
