import Link from "next/link";
import { SalesList } from "@/components/sales/sales-view";
import { crmApi, requireUser } from "@/lib/api";
import type { Page } from "@/lib/crm";
import type { SalesDocument } from "@/lib/sales";

export default async function Documents({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireUser("customer");
  const { page } = await searchParams;
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const records = await crmApi<Page<SalesDocument>>(`/portal/documents?page=${number}`);
  return <main id="main-content" className="portal-main"><Link href="/portal" className="back-link">Back to customer portal</Link>
    <div className="page-heading"><div><h1>Documents</h1><p>Estimates and invoices shared with your account.</p></div></div>
    <SalesList records={records} base="/portal/documents" />
  </main>;
}
