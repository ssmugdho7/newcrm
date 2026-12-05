import Link from "next/link";
import { OrderForm } from "@/components/purchasing/order-form";
import { crmApi, requirePermission } from "@/lib/api";
import { recordId, type OrderOptions } from "@/lib/purchasing";

export const metadata = { title: "New purchase order" };

export default async function NewPurchaseOrder({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermission("purchasing.manage");
  const vendor = recordId((await searchParams).vendor ?? "");
  const { data } = await crmApi<{ data: OrderOptions }>("/purchase-orders/options");
  return <>
    <Link href="/admin/purchase-orders" className="back-link">Back to purchase orders</Link>
    <div className="page-heading"><div><h1>New purchase order</h1><p>Save it as a draft, then mark it ordered when you place it.</p></div></div>
    {data.vendors.length ? <OrderForm options={data} vendor={vendor} />
      : <p className="notice">Add a subcontractor or supplier first. <Link href="/admin/vendors/new">Add vendor</Link></p>}
  </>;
}
