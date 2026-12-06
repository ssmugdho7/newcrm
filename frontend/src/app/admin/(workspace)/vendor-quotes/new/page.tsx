import Link from "next/link";
import { QuoteForm } from "@/components/purchasing/vendor-quote-forms";
import { crmApi, requirePermission } from "@/lib/api";
import { recordId, type OrderOptions } from "@/lib/purchasing";

export const metadata = { title: "Add vendor quote" };

export default async function NewVendorQuote({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermission("purchasing.manage");
  const vendor = recordId((await searchParams).vendor ?? "");
  const { data } = await crmApi<{ data: OrderOptions }>("/purchase-orders/options");
  return <>
    <Link href="/admin/vendor-quotes" className="back-link">Back to vendor quotes</Link>
    <div className="page-heading"><div><h1>Add vendor quote</h1><p>Record the price a subcontractor or supplier gave you.</p></div></div>
    {data.vendors.length ? <QuoteForm options={data} vendor={vendor} />
      : <p className="notice">Add a subcontractor or supplier first. <Link href="/admin/vendors/new">Add vendor</Link></p>}
  </>;
}
