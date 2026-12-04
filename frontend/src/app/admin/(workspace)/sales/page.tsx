import Link from "next/link";
import { SalesList } from "@/components/sales/sales-view";
import { buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import type { Page } from "@/lib/crm";
import type { SalesDocument } from "@/lib/sales";

export default async function Sales({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePermission("sales.manage");
  const { page } = await searchParams;
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const records = await crmApi<Page<SalesDocument>>(`/sales/documents?page=${number}`);
  return <>
    <div className="page-heading"><div><h1>Sales documents</h1><p>Prepare estimates and invoices and publish them to customer accounts.</p></div>
      <Link href="/admin/sales/new" className={buttonClass({ variant: "primary" })}>New document</Link></div>
    <SalesList records={records} base="/admin/sales" />
  </>;
}
