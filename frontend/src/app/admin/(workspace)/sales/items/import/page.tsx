import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { Panel } from "@/components/ui";
import { ItemImportForm } from "@/components/sales/item-import-form";
import { getT, requirePermission, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Import price list items");

export default async function ImportItems() {
  const t = await getT();
  await requirePermission("sales.manage");
  return <>
    <Link className="back-link" href="/admin/sales/items"><ArrowLeft size={16} /> {t("Back to the price list")}</Link>
    <div className="page-heading"><div><h1>{t("Import price list items")}</h1><p>{t("Bring in items from a spreadsheet. Check the file first to see what will be added, updated or skipped, and why.")}</p></div></div>
    <Panel className="lead-form"><ItemImportForm /></Panel>
  </>;
}
