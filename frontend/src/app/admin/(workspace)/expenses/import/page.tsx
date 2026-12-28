import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { ExpenseImportForm } from "@/components/finance/expense-import-form";
import { Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { ExpenseCategory } from "@/lib/finance";

export const generateMetadata = translatedTitle("Import expenses");

export default async function ImportExpenses() {
  const t = await getT();
  await requirePermission("sales.manage");
  const { data } = await crmApi<{ data: ExpenseCategory[] }>("/expense-categories");
  return <>
    <Link className="back-link" href="/admin/expenses"><ArrowLeft size={16} /> {t("Back to expenses")}</Link>
    <div className="page-heading"><div><h1>{t("Import expenses")}</h1><p>{t("Add many expenses at once from a spreadsheet. Check the file first: nothing is saved until you press Import expenses.")}</p></div></div>
    <Panel className="lead-form"><ExpenseImportForm categories={data} /></Panel>
  </>;
}
