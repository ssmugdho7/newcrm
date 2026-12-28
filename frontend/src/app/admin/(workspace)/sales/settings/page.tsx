import Link from "@/platform/link";
import { CompanyPanel, DefaultsPanel, NumberingPanel, PdfLayoutPanel, TaxRatesPanel } from "@/components/sales/sales-settings";
import { getAppearance } from "@/lib/appearance-server";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { SalesSettings } from "@/lib/sales";

export const generateMetadata = translatedTitle("Sales settings");

/** Sales staff can see company details, the PDF layout, the tax list and numbering; administrators change them. */
export default async function SalesSettingsPage() {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const [{ data }, appearance] = await Promise.all([crmApi<{ data: SalesSettings }>("/sales/settings"), getAppearance()]);
  const editable = user.role === "admin";
  return <>
    <Link href="/admin/invoices" className="back-link">{t("Back to invoices")}</Link>
    <div className="page-heading"><div><h1>{t("Sales settings")}</h1><p>{t("Your company details and how PDFs look, the tax rates offered on estimate and invoice lines, and how new documents are numbered.")}</p></div></div>
    <div className="sales-settings-stack">
      <CompanyPanel company={data.company} editable={editable} />
      <PdfLayoutPanel layout={data.pdf_layout} brandColor={appearance.primary_color} editable={editable} />
      <TaxRatesPanel taxes={data.taxes} editable={editable} />
      <DefaultsPanel defaults={data.defaults} editable={editable} />
      <NumberingPanel numbering={data.numbering} editable={editable} />
    </div>
  </>;
}
