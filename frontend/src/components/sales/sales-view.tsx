import Link from "next/link";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { salesLabels, usd, type SalesDocument } from "@/lib/sales";
import type { Page } from "@/lib/crm";

export function SalesList({ records, base }: { records: Page<SalesDocument>; base: string }) {
  return <Panel>
    {records.data.length ? <DataTable label="Sales documents"><thead><tr><th>Document</th><th>Type</th><th>Status</th><th>Total</th></tr></thead>
      <tbody>{records.data.map((doc) => <tr key={doc.id}><th scope="row"><Link href={`${base}/${doc.id}`}>{doc.number} · {doc.title}</Link>{doc.customer && <div><small>{doc.customer.name}</small></div>}</th>
        <td>{salesLabels[doc.kind]}</td><td>{salesLabels[doc.status]}</td><td>{usd(doc.total_cents)}</td></tr>)}</tbody></DataTable>
      : <div className="empty-state"><p>No documents on this page.</p></div>}
    {records.meta.last_page > 1 && <nav className="table-footer" aria-label="Document pages">
      {records.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`${base}?page=${records.meta.current_page - 1}`}>Previous</Link>}
      <span>Page {records.meta.current_page} of {records.meta.last_page}</span>
      {records.meta.current_page < records.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`${base}?page=${records.meta.current_page + 1}`}>Next</Link>}
    </nav>}
  </Panel>;
}

export function SalesDetail({ document }: { document: SalesDocument }) {
  return <Panel>
    <DataTable label="Document line items"><thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Amount</th></tr></thead>
      <tbody>{document.items?.map((item, index) => <tr key={index}><th scope="row">{item.description}</th><td>{item.quantity}</td><td>{usd(item.unit_cents)}</td><td>{usd(item.quantity * item.unit_cents)}</td></tr>)}</tbody>
    </DataTable>
    <div className="panel-heading sales-total"><span>Total</span><strong>{usd(document.total_cents)}</strong></div>
    {document.notes && <p className="sales-notes">{document.notes}</p>}
  </Panel>;
}
