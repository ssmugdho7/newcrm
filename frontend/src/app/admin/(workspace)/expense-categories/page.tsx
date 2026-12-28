import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { CategoryList, type CategoryRow } from "@/components/finance/category-list";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Expense categories");

export default async function ExpenseCategoriesPage() {
  const t = await getT();
  await requireAdmin();
  const { data } = await crmApi<{ data: CategoryRow[] }>("/expense-categories");
  return <>
    <Link className="back-link" href="/admin/expenses"><ArrowLeft size={16} /> {t("Back to expenses")}</Link>
    <div className="page-heading"><div><h1>{t("Expense categories")}</h1><p>{t("What your costs are sorted into. A new name shows everywhere, on old expenses and in reports too.")}</p></div></div>
    <Panel className="profile-card" aria-labelledby="categories-heading"><h2 id="categories-heading">{t("Categories")}</h2><CategoryList key={data.map(({ id }) => id).join()} categories={data} /></Panel>
  </>;
}
