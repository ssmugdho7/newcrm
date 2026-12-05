import { SalesList } from "@/components/sales/sales-view";
import { crmApi, requirePortal } from "@/lib/api";
import type { Page } from "@/lib/crm";
import { usd, type SalesDocument } from "@/lib/sales";

export const metadata = { title: "Documents" };

export default async function Documents({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePortal("invoices", "estimates");
  const { page } = await searchParams;
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const records = await crmApi<Page<SalesDocument>>(`/portal/documents?page=${number}`);
  const owed = records.data.reduce((sum, doc) => sum + (doc.kind === "invoice" && doc.status === "published" ? doc.balance_cents : 0), 0);
  return <>
    <div className="page-heading"><div><h1>Documents</h1><p>Estimates and invoices shared with your account.{owed > 0 && <> Balance due on this page: <strong>{usd(owed)}</strong>.</>}</p></div></div>
    <SalesList records={records} base="/portal/documents" />
  </>;
}
