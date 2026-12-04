import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CreateLeadForm } from "@/components/create-lead-form";
import { crmApi, requireUser } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";

export const metadata = { title: "New lead" };

export default async function NewLead() {
  await requireUser("staff");
  const { data } = await crmApi<{ data: StaffMember[] }>("/staff");
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> Back to leads</Link>
    <div className="page-heading"><div><h1>New lead</h1><p>Capture an inquiry and give your team someone to follow up with.</p></div></div>
    <CreateLeadForm staff={data} />
  </>;
}
