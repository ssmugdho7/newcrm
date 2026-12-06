import Link from "next/link";
import { BillForm } from "@/components/purchasing/vendor-bill-forms";
import { crmApi, requirePermission } from "@/lib/api";
import { recordId } from "@/lib/purchasing";
import type { BillOptions } from "@/lib/vendor-bills";

export const metadata = { title: "Add vendor bill" };

export default async function NewVendorBill({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermission("purchasing.manage");
  const raw = await searchParams;
  const { data } = await crmApi<{ data: BillOptions }>("/vendor-bills/options");
  return <>
    <Link href="/admin/vendor-bills" className="back-link">Back to vendor bills</Link>
    <div className="page-heading"><div><h1>Add vendor bill</h1><p>Enter the bill as the subcontractor or supplier sent it, then record payments as you make them.</p></div></div>
    {data.vendors.length ? <BillForm options={data} preset={{ vendor: recordId(raw.vendor ?? ""), order: recordId(raw.order ?? "") }} />
      : <p className="notice">Add a subcontractor or supplier first. <Link href="/admin/vendors/new">Add vendor</Link></p>}
  </>;
}
