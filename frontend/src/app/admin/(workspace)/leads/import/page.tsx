import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { LeadImportForm } from "@/components/leads/lead-import-form";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import { leadCatalog } from "@/lib/leads-server";
import type { StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("Import leads");

export default async function ImportLeads() {
  const t = await getT();
  await requireAdmin();
  const [catalog, staff] = await Promise.all([leadCatalog(), crmApi<{ data: StaffMember[] }>("/staff")]);
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <div className="page-heading"><div><h1>{t("Import leads")}</h1><p>{t("Bring in leads from a spreadsheet. Check the file first to see which rows will be skipped and why.")}</p></div></div>
    <Panel className="lead-form"><LeadImportForm catalog={catalog} staff={staff.data} /></Panel>
  </>;
}
