import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { CreateLeadForm } from "@/components/create-lead-form";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import { leadCatalog } from "@/lib/leads-server";

export const generateMetadata = translatedTitle("New lead");

export default async function NewLead() {
  const t = await getT();
  await requireUser("staff");
  const [{ data }, catalog] = await Promise.all([crmApi<{ data: StaffMember[] }>("/staff"), leadCatalog()]);
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <div className="page-heading"><div><h1>{t("New lead")}</h1><p>{t("Capture an inquiry and give your team someone to follow up with.")}</p></div></div>
    <CreateLeadForm staff={data} catalog={catalog} />
  </>;
}
