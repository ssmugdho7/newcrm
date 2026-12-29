import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "@/platform/navigation";
import { early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { ConversionForm } from "../../_components/forms";
import { fetchConversion, fetchGroups, validId } from "../../_components/server";

export const generateMetadata = translatedTitle("Convert lead to customer");
export default async function ConvertLeadPage({ params }: { params: Promise<{ leadId: string }> }) {
  const t = await getT();
  await requirePermission("customers.manage");
  early("/customer-groups");
  const lead = await fetchConversion(validId((await params).leadId));
  if (lead.customer_id !== null) redirect(`/admin/customers/${lead.customer_id}`);
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <div className="page-heading"><div><h1>{t("Convert lead to customer")}</h1><p>{t("Review the account details. Converting marks the lead as won.")}</p></div></div>
    <ConversionForm lead={lead} groups={await fetchGroups()} />
  </>;
}
