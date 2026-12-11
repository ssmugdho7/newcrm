import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StatementView } from "@/components/sales/statement-view";
import { crmApi, requirePortal } from "@/lib/api";
import { todayInNewYork } from "@/lib/sales";
import { statementRange, type Statement } from "@/lib/statements";

export const metadata = { title: "Account statement" };

export default async function PortalStatement({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePortal("invoices");
  const range = statementRange(await searchParams, todayInNewYork());
  const { data } = await crmApi<{ data: Statement }>(`/portal/statement?${new URLSearchParams(range)}`);
  return <>
    <Link className="back-link no-print" href="/portal/documents"><ArrowLeft size={16} /> Back to documents</Link>
    <div className="page-heading no-print"><div><h1>Account statement</h1><p>Your invoices, payments and credits for the period you choose.</p></div></div>
    <StatementView statement={data} action="/portal/statement" documentBase="/portal/documents" />
  </>;
}
