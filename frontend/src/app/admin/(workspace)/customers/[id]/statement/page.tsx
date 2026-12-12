import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StatementView } from "@/components/sales/statement-view";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { todayInNewYork } from "@/lib/sales";
import { statementRange, type Statement } from "@/lib/statements";

export const metadata = { title: "Account statement" };

export default async function CustomerStatement({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePermission("sales.view");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const range = statementRange(await searchParams, todayInNewYork());
  const { data } = await crmApi<{ data: Statement }>(`/customers/${id}/statement?${new URLSearchParams(range)}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link className="back-link no-print" href={`/admin/customers/${id}`}><ArrowLeft size={16} /> Back to customer</Link>
    <div className="page-heading no-print"><div><p className="eyebrow">Customer account</p><h1>Account statement</h1><p>Published invoices, payments and credit notes. Drafts and void documents are left out.</p></div></div>
    <StatementView statement={data} action={`/admin/customers/${id}/statement`} documentBase="/admin/sales" />
  </>;
}
