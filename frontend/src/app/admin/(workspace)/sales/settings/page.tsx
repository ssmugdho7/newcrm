import Link from "next/link";
import { NumberingPanel, TaxRatesPanel } from "@/components/sales/sales-settings";
import { crmApi, requirePermission } from "@/lib/api";
import type { SalesSettings } from "@/lib/sales";

export const metadata = { title: "Taxes and numbering" };

/** Sales staff can see the tax list and numbering; administrators change them. */
export default async function SalesSettingsPage() {
  const user = await requirePermission("sales.manage");
  const { data } = await crmApi<{ data: SalesSettings }>("/sales/settings");
  const editable = user.role === "admin";
  return <>
    <Link href="/admin/sales" className="back-link">Back to sales</Link>
    <div className="page-heading"><div><h1>Taxes and numbering</h1><p>The tax rates offered on estimate and invoice lines, and how new documents are numbered.</p></div></div>
    <div className="sales-settings-stack">
      <TaxRatesPanel taxes={data.taxes} editable={editable} />
      <NumberingPanel numbering={data.numbering} editable={editable} />
    </div>
  </>;
}
