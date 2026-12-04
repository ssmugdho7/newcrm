import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/api";
import { ConversionForm } from "../../_components/forms";
import { fetchConversion, validId } from "../../_components/server";

export const metadata = { title: "Convert lead to customer" };
export default async function ConvertLeadPage({ params }: { params: Promise<{ leadId: string }> }) {
  await requirePermission("customers.manage");
  const lead = await fetchConversion(validId((await params).leadId));
  if (lead.customer_id !== null) redirect(`/admin/customers/${lead.customer_id}`);
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> Back to leads</Link>
    <div className="page-heading"><div><h1>Convert lead to customer</h1><p>Review the account details. Converting marks the lead as won.</p></div></div>
    <ConversionForm lead={lead} />
  </>;
}
