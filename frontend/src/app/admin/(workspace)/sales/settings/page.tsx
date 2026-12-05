import Link from "next/link";
import { CompanyPanel, NumberingPanel, TaxRatesPanel } from "@/components/sales/sales-settings";
import { crmApi, requirePermission } from "@/lib/api";
import type { SalesSettings } from "@/lib/sales";

export const metadata = { title: "Sales settings" };

/** Sales staff can see company details, the tax list and numbering; administrators change them. */
export default async function SalesSettingsPage() {
  const user = await requirePermission("sales.manage");
  const { data } = await crmApi<{ data: SalesSettings }>("/sales/settings");
  const editable = user.role === "admin";
  return <>
    <Link href="/admin/sales" className="back-link">Back to sales</Link>
    <div className="page-heading"><div><h1>Sales settings</h1><p>Your company details on PDFs, the tax rates offered on estimate and invoice lines, and how new documents are numbered.</p></div></div>
    <div className="sales-settings-stack">
      <CompanyPanel company={data.company} editable={editable} />
      <TaxRatesPanel taxes={data.taxes} editable={editable} />
      <NumberingPanel numbering={data.numbering} editable={editable} />
    </div>
  </>;
}
