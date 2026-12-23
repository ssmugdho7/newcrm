import Link from "next/link";
import { ExpenseForm } from "@/components/finance/expense-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Add expense");

export default async function NewExpense({ searchParams }: { searchParams: Promise<{ customer?: string; project?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { data } = await crmApi<{ data: Parameters<typeof ExpenseForm>[0]["options"] }>("/finance/options");
  const { customer, project } = await searchParams;
  return <>
    <Link href="/admin/expenses" className="back-link">{t("Back to expenses")}</Link>
    <div className="page-heading"><div><h1>{t("Add expense")}</h1><p>{t("Record a cost now so job profit stays accurate.")}</p></div></div>
    <ExpenseForm options={data} customer={data.customers.find(({ id }) => id === Number(customer))?.id} project={data.projects.find(({ id }) => id === Number(project))} />
  </>;
}
