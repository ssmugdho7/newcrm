import Link from "next/link";
import { ExternalLink, ShoppingBag } from "lucide-react";
import { ProductCard } from "@/components/store/product-card";
import { NewProduct, ProductTools } from "@/components/store/product-forms";
import styles from "@/components/store/store.module.css";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import { byCategory, money, type StoreAdmin } from "@/lib/store";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Online store" };

/** The services customers can order online (legacy Online Customer Shopping), and the latest orders. */
export default async function StorePage() {
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const { data, meta } = await crmApi<StoreAdmin>("/store/products");
  return <>
    <div className="page-heading"><div><h1>Online store</h1><p>Services customers can order. Each order becomes an invoice on their account that they can pay online.</p></div>
      {meta.enabled && <a className={buttonClass()} href="/store" target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />Open the store</a>}</div>
    {!meta.enabled && <p className="notice warning" role="status">The store is closed to customers. An administrator can open it under <Link href="/admin/addons">Add-ons</Link> (Online store).</p>}
    <Panel><h2>Latest orders</h2>
      {meta.orders.length === 0 ? <p className="muted">No orders yet.</p> : <DataTable label="Latest orders"><thead><tr><th>Customer</th><th>Ordered</th><th className="numeric">Total</th><th>Invoice</th></tr></thead>
        <tbody>{meta.orders.map((order) => <tr key={order.id}>
          <th scope="row"><Link href={`/admin/customers/${order.customer_id}`}>{order.customer ?? "Customer"}</Link><div><small className="muted">{formatDay(order.ordered_at.slice(0, 10))}{order.ordered_by && ` · ${order.ordered_by}`}</small></div></th>
          <td>{order.items.join(", ")}</td>
          <td className="numeric">{money(order.total_cents)}</td>
          <td>{order.invoice_id ? <Link href={`/admin/sales/${order.invoice_id}`}>{order.void ? "Void" : order.paid ? "Paid" : "Open"}</Link> : <span className="muted">—</span>}</td>
        </tr>)}</tbody></DataTable>}
    </Panel>
    {editable && <NewProduct categories={meta.categories} />}
    {data.length === 0 && <Panel className="empty-state"><ShoppingBag size={24} aria-hidden="true" /><h2>No products yet</h2><p>Add the services customers can order.</p></Panel>}
    {byCategory(data).map(([category, products]) => <section key={category} className={styles.group} aria-label={category || "No category"}>
      <h2>{category || "No category"}</h2>
      <ul className={styles.grid}>{products.map((product) => <ProductCard key={product.id} product={product} dimmed={!product.active}
        footer={<ProductTools product={product} categories={meta.categories} editable={editable} />}>
        {!product.active && <span className="pill pill-closed">Not for sale</span>}
      </ProductCard>)}</ul>
    </section>)}
  </>;
}
