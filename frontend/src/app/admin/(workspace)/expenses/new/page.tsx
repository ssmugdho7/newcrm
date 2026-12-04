import Link from "next/link";
import { ExpenseForm } from "@/components/finance/expense-form";
import { crmApi, requirePermission } from "@/lib/api";

export const metadata = { title: "Add expense" };

export default async function NewExpense() {
  await requirePermission("sales.manage");
  const { data } = await crmApi<{ data: Parameters<typeof ExpenseForm>[0]["options"] }>("/finance/options");
  return <>
    <Link href="/admin/expenses" className="back-link">Back to expenses</Link>
    <div className="page-heading"><div><h1>Add expense</h1><p>Record a cost now so job profit stays accurate.</p></div></div>
    <ExpenseForm options={data} />
  </>;
}
