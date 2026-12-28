import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { PortalUpload } from "@/components/purchasing/vendor-portal";
import { DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi } from "@/lib/api";
import { insuranceLabels, orderStatusLabels, type VendorPortalView } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";
import { billStateLabels } from "@/lib/vendor-bills";
import { vendorContractStatuses, type VendorContractStatus } from "@/lib/vendor-contracts";

export const metadata = { title: "Your vendor page", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** The signed-out page behind a vendor's private portal link. */
export default async function VendorPortalPage({ params }: { params: Promise<{ id: string; hash: string }> }) {
  const { id, hash } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^[A-Za-z0-9]{40}$/.test(hash)) notFound();
  const { data } = await crmApi<{ data: VendorPortalView }>(`/public/vendor-portal/${id}/${hash}`, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 429)) notFound();
    throw error;
  });
  const owed = data.bills.reduce((sum, bill) => sum + bill.balance_cents, 0);
  return <div className="portal">
    <header className="portal-header"><Brand /></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading"><div><p className="eyebrow">Vendor page · {data.company}</p><h1>{data.name}</h1>
        <p>Your orders, subcontracts and bills with {data.company}. Keep this link private.</p></div></div>
      {data.insurance_warning && <p className="notice error" role="status">{insuranceLabels[data.insurance_warning]}{data.insurance_expires_on ? ` (${formatDay(data.insurance_expires_on)})` : ""}. Please send a current certificate below.</p>}
      <dl className="sales-facts"><div><dt>Open orders</dt><dd>{data.orders.filter((order) => order.status === "sent").length}</dd></div><div><dt>Still to be paid</dt><dd>{usd(owed)}</dd></div></dl>
      <Panel><h2>Purchase orders</h2>{data.orders.length ? <DataTable label="Purchase orders"><thead><tr><th>Order</th><th>Status</th><th>Needed by</th><th className="numeric">Total</th></tr></thead>
        <tbody>{data.orders.map((order) => <tr key={order.number}>
          <th scope="row">{order.link ? <Link href={order.link}>{order.title}</Link> : order.title}<div><small>{order.number}{order.project ? ` · ${order.project}` : ""}</small></div></th>
          <td>{orderStatusLabels[order.status]}{order.confirmed && <div><small>You confirmed receipt</small></div>}</td>
          <td>{order.expected_on ? formatDay(order.expected_on) : <span className="muted">—</span>}</td><td className="numeric">{usd(order.total_cents)}</td></tr>)}</tbody></DataTable>
        : <p className="muted">No open orders.</p>}</Panel>
      {data.contracts.length > 0 && <Panel><h2>Subcontracts</h2><DataTable label="Subcontracts"><thead><tr><th>Contract</th><th>Status</th><th className="numeric">Value</th></tr></thead>
        <tbody>{data.contracts.map((contract) => <tr key={contract.number}>
          <th scope="row">{contract.link ? <Link href={contract.link}>{contract.title}</Link> : contract.title}<div><small>{contract.number}</small></div></th>
          <td>{vendorContractStatuses[contract.status as VendorContractStatus] ?? contract.status}</td><td className="numeric">{contract.value_cents ? usd(contract.value_cents) : <span className="muted">—</span>}</td></tr>)}</tbody></DataTable></Panel>}
      {data.bills.length > 0 && <Panel><h2>Your bills</h2><DataTable label="Your bills"><thead><tr><th>Bill</th><th>Status</th><th>Due</th><th className="numeric">Still to be paid</th></tr></thead>
        <tbody>{data.bills.map((bill, index) => <tr key={`${bill.number}-${index}`}>
          <th scope="row">{bill.title}<div><small>{bill.number ?? formatDay(bill.billed_on)}</small></div></th>
          <td>{billStateLabels[bill.state]}</td><td>{bill.due_on ? formatDay(bill.due_on) : <span className="muted">—</span>}</td>
          <td className="numeric">{usd(bill.balance_cents)}<div><small className="muted">of {usd(bill.amount_cents)}</small></div></td></tr>)}</tbody></DataTable></Panel>}
      <Panel><h2>Documents</h2>
        {data.documents.length ? <ul className="plain-list">{data.documents.map((document, index) => <li key={index}>{document.name}{document.added_on ? <small className="muted"> · {formatDay(document.added_on)}</small> : null}</li>)}</ul>
          : <p className="muted">No documents on file yet.</p>}
        <h3>Send a document</h3><PortalUpload id={data.id} hash={hash} /></Panel>
    </main>
  </div>;
}
