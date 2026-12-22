import { can } from "@/lib/crm";
import { RecordFiles } from "@/components/record-files";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseForm } from "@/components/finance/expense-form";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { Expense } from "@/lib/finance";

export const generateMetadata = translatedTitle("Edit expense");

export default async function EditExpense({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [expense, options] = await Promise.all([
    crmApi<{ data: Expense }>(`/expenses/${id}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    }),
    crmApi<{ data: Parameters<typeof ExpenseForm>[0]["options"] }>("/finance/options"),
  ]);
  return <>
    <Link href="/admin/expenses" className="back-link">{t("Back to expenses")}</Link>
    <div className="page-heading"><div><h1>{expense.data.title}</h1><p>{expense.data.recorded_by ? t("Recorded by {recorded_by}", { recorded_by: expense.data.recorded_by }) : editable ? t("Edit this expense.") : t("You can see this expense but not change it.")}</p></div></div>
    <RecordFiles type="expense" id={expense.data.id} shareable={Boolean(expense.data.customer)} editable={editable} />
    {editable ? <ExpenseForm expense={expense.data} options={options.data} />
      : <fieldset disabled className="read-only"><legend className="visually-hidden">{t("Expense details (read-only)")}</legend><ExpenseForm expense={expense.data} options={options.data} /></fieldset>}
  </>;
}
