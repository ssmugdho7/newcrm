import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { ExpenseForm, type ExpenseOptions } from "@/components/finance/expense-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { readExpense } from "@/lib/expenses-server";

export const generateMetadata = translatedTitle("Edit expense");

export default async function EditExpense({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const [expense, options] = await Promise.all([readExpense((await params).id), crmApi<{ data: ExpenseOptions }>("/finance/options").then((result) => result.data)]);
  return <>
    <Link href={`/admin/expenses/${expense.id}`} className="back-link"><ArrowLeft size={16} /> {t("Back to the expense")}</Link>
    <div className="page-heading"><div><h1>{t("Edit expense")}</h1><p>{expense.title}</p></div></div>
    <ExpenseForm expense={expense} options={options} />
  </>;
}
