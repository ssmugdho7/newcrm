import Link from "next/link";
import { FileText } from "lucide-react";
import { SalesList } from "@/components/sales/sales-view";
import { buttonClass } from "@/components/ui";
import { crmApi, getT, requirePortal, translatedTitle } from "@/lib/api";
import { portalCan, type Page } from "@/lib/crm";
import { usd, type SalesDocument } from "@/lib/sales";

export const generateMetadata = translatedTitle("Documents");

export default async function Documents({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requirePortal("invoices", "estimates");
  const t = await getT();
  const { page } = await searchParams;
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const records = await crmApi<Page<SalesDocument>>(`/portal/documents?page=${number}`);
  const owed = records.data.reduce((sum, doc) => sum + (doc.kind === "invoice" && doc.status === "published" ? doc.balance_cents : 0), 0);
  return <>
    <div className="page-heading"><div><h1>{t("Documents")}</h1><p>{t("Estimates and invoices shared with your account.")}{owed > 0 && <> {t("Balance due on this page:")} <strong>{usd(owed)}</strong>.</>}</p></div>
      {portalCan(user, "invoices") && <Link className={buttonClass()} href="/portal/statement"><FileText size={16} aria-hidden="true" />{t("Account statement")}</Link>}</div>
    <SalesList records={records} base="/portal/documents" t={t} />
  </>;
}
