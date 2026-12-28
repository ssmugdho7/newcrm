import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { CustomerImportForm } from "@/components/customers/customer-import-form";
import type { CustomerGroup } from "@/components/customers/assignments";
import { Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Import customers");

export default async function ImportCustomers() {
  const t = await getT();
  await requirePermission("customers.manage");
  const { data: groups } = await crmApi<{ data: CustomerGroup[] }>("/customer-groups");
  return <>
    <Link className="back-link" href="/admin/customers"><ArrowLeft size={16} /> {t("Back to customers")}</Link>
    <div className="page-heading"><div><h1>{t("Import customers")}</h1><p>{t("Add many customers at once from a spreadsheet. Check the file first: nothing is saved until you press Import customers.")}</p></div></div>
    <Panel className="lead-form"><CustomerImportForm groups={groups} /></Panel>
  </>;
}
