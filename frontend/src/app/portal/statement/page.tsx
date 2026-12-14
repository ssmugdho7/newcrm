import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StatementView } from "@/components/sales/statement-view";
import { crmApi, getT, requirePortal, translatedTitle } from "@/lib/api";
import { todayInNewYork } from "@/lib/sales";
import { statementRange, type Statement } from "@/lib/statements";

export const generateMetadata = translatedTitle("Account statement");

export default async function PortalStatement({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePortal("invoices");
  const t = await getT();
  const range = statementRange(await searchParams, todayInNewYork());
  const { data } = await crmApi<{ data: Statement }>(`/portal/statement?${new URLSearchParams(range)}`);
  return <>
    <Link className="back-link no-print" href="/portal/documents"><ArrowLeft size={16} /> {t("Back to documents")}</Link>
    <div className="page-heading no-print"><div><h1>{t("Account statement")}</h1><p>{t("Your invoices, payments and credits for the period you choose.")}</p></div></div>
    <StatementView statement={data} action="/portal/statement" documentBase="/portal/documents" t={t} />
  </>;
}
