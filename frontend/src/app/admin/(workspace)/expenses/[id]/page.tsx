import { RecordFiles } from "@/components/record-files";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseForm } from "@/components/finance/expense-form";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import type { Expense } from "@/lib/finance";

export const metadata = { title: "Edit expense" };

export default async function EditExpense({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("sales.manage");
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
    <Link href="/admin/expenses" className="back-link">Back to expenses</Link>
    <div className="page-heading"><div><h1>{expense.data.title}</h1><p>{expense.data.recorded_by ? `Recorded by ${expense.data.recorded_by}` : "Edit this expense."}</p></div></div>
    <RecordFiles type="expense" id={expense.data.id} shareable={Boolean(expense.data.customer)} />
    <ExpenseForm expense={expense.data} options={options.data} />
  </>;
}
