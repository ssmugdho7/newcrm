import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { ExpenseForm, type ExpenseOptions } from "@/components/finance/expense-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { readExpense } from "@/lib/expenses-server";

export const generateMetadata = translatedTitle("Add expense");

export default async function NewExpense({ searchParams }: { searchParams: Promise<{ customer?: string; project?: string; copy?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { customer, project, copy } = await searchParams;
  const [{ data }, source] = await Promise.all([crmApi<{ data: ExpenseOptions }>("/finance/options"), copy ? readExpense(copy) : undefined]);
  return <>
    <Link href="/admin/expenses" className="back-link"><ArrowLeft size={16} /> {t("Back to expenses")}</Link>
    <div className="page-heading"><div><h1>{t("Add expense")}</h1><p>{source ? t("A copy of “{name}”, dated today. Nothing is saved until you press Add expense.", { name: source.title }) : t("Record a cost now so job profit stays accurate.")}</p></div></div>
    <ExpenseForm options={data} copy={source} customer={data.customers.find(({ id }) => id === Number(customer))?.id} project={data.projects.find(({ id }) => id === Number(project))} />
  </>;
}
