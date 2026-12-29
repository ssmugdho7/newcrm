import { can } from "@/lib/crm";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Plus } from "lucide-react";
import { VendorFiles, VendorForm } from "@/components/purchasing/vendor-form";
import { ApplicationReview } from "@/components/purchasing/vendor-application";
import { VendorPortalPanel } from "@/components/purchasing/vendor-portal";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { insuranceLabels, orderStatusLabels, vendorTypeLabels, type VendorDetail } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";
import { vendorContractStatuses, type VendorContractSummary } from "@/lib/vendor-contracts";
import { billStateLabels, quoteStatusLabels } from "@/lib/vendor-bills";

export const generateMetadata = translatedTitle("Vendor");

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  early(`/vendor-contracts?vendor_id=${Number(id)}`);
  const { data } = await crmApi<{ data: VendorDetail }>(`/vendors/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const contracts = (await crmApi<{ data: VendorContractSummary[] }>(`/vendor-contracts?vendor_id=${data.id}`)).data;
  return <>
    <Link href="/admin/vendors" className="back-link">{t("Back to subcontractors and suppliers")}</Link>
    <div className="page-heading"><div><p className="eyebrow">{t(vendorTypeLabels[data.type])}{data.trade ? ` · ${data.trade}` : ""}</p><h1>{data.name}</h1>
      {data.insurance_warning && <p className="notice error" role="status">{t(insuranceLabels[data.insurance_warning])}{data.insurance_expires_on ? ` (${formatDay(data.insurance_expires_on, undefined, t.locale)})` : ""}.</p>}</div>
      {editable && data.active && <div className="form-actions">
        <Link href={`/admin/vendor-quotes/new?vendor=${data.id}`} className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("Add quote")}</Link>
        <Link href={`/admin/vendor-bills/new?vendor=${data.id}`} className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("Add bill")}</Link>
        <Link href={`/admin/vendor-contracts/new?vendor=${data.id}`} className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("New subcontract")}</Link>
        <Link href={`/admin/purchase-orders/new?vendor=${data.id}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New order")}</Link></div>}</div>
    <ApplicationReview key={`${data.application_status}`} vendor={data} editable={editable} />
    <dl className="sales-facts"><div><dt>{t("Received orders")}</dt><dd>{usd(data.spent_cents)}</dd></div><div><dt>{t("Still owed")}</dt><dd>{usd(data.owed_cents ?? 0)}</dd></div><div><dt>{t("Orders")}</dt><dd>{data.orders.length}</dd></div><div><dt>{t("Documents")}</dt><dd>{data.files.length}</dd></div></dl>
    <VendorFiles vendor={data.id} files={data.files} editable={editable} />
    {editable && <VendorPortalPanel key={`${data.portal_link}-${data.portal_emailed_at}`} vendor={data} />}
    {data.orders.length > 0 && <Panel><h2>{t("Orders")}</h2><DataTable label={t("Orders")}><thead><tr><th>{t("Order")}</th><th>{t("Status")}</th><th>{t("Date")}</th><th className="numeric">{t("Total")}</th></tr></thead>
      <tbody>{data.orders.map((order) => <tr key={order.id}>
        <th scope="row"><Link href={`/admin/purchase-orders/${order.id}`}>{order.title}</Link><div><small>{order.number}{order.project ? ` · ${order.project.name}` : ""}</small></div></th>
        <td>{t(orderStatusLabels[order.status])}</td><td>{order.ordered_on ? formatDay(order.ordered_on, undefined, t.locale) : <span className="muted">—</span>}</td>
        <td className="numeric">{usd(order.total_cents)}</td></tr>)}</tbody></DataTable></Panel>}
    {(data.bills ?? []).length > 0 && <Panel><h2>{t("Bills")}</h2><DataTable label={t("Bills")}><thead><tr><th>{t("Bill")}</th><th>{t("Status")}</th><th>{t("Due")}</th><th className="numeric">{t("Balance")}</th></tr></thead>
      <tbody>{data.bills!.map((bill) => <tr key={bill.id}>
        <th scope="row"><Link href={`/admin/vendor-bills/${bill.id}`}>{bill.title}</Link><div><small>{bill.number ?? formatDay(bill.billed_on, undefined, t.locale)}</small></div></th>
        <td>{t(billStateLabels[bill.state])}{bill.overdue && <div><small className="field-error">{t("Overdue")}</small></div>}</td>
        <td>{bill.due_on ? formatDay(bill.due_on, undefined, t.locale) : <span className="muted">—</span>}</td><td className="numeric">{usd(bill.balance_cents)}</td></tr>)}</tbody></DataTable></Panel>}
    {(data.quotes ?? []).length > 0 && <Panel><h2>{t("Quotes")}</h2><DataTable label={t("Quotes")}><thead><tr><th>{t("Quote")}</th><th>{t("Status")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
      <tbody>{data.quotes!.map((quote) => <tr key={quote.id}>
        <th scope="row"><Link href={`/admin/vendor-quotes/${quote.id}`}>{quote.title}</Link><div><small>{quote.number ?? (quote.quoted_on ? formatDay(quote.quoted_on, undefined, t.locale) : "")}</small></div></th>
        <td>{t(quoteStatusLabels[quote.status])}</td><td className="numeric">{usd(quote.amount_cents)}</td></tr>)}</tbody></DataTable></Panel>}
    {(data.projects ?? []).length > 0 && <Panel><h2>{t("Projects")}</h2><DataTable label={t("Projects")}><thead><tr><th>{t("Project")}</th><th>{t("Trade")}</th><th>{t("Scope")}</th></tr></thead>
      <tbody>{data.projects!.map((project) => <tr key={project.id}>
        <th scope="row"><Link href={`/admin/projects/${project.id}`}>{project.name}</Link></th>
        <td>{project.trade ?? <span className="muted">—</span>}</td><td>{project.scope ?? <span className="muted">—</span>}</td></tr>)}</tbody></DataTable></Panel>}
    {contracts.length > 0 && <Panel><h2>{t("Subcontracts")}</h2><DataTable label={t("Subcontracts")}><thead><tr><th>{t("Contract")}</th><th>{t("Status")}</th><th className="numeric">{t("Value")}</th></tr></thead>
      <tbody>{contracts.map((contract) => <tr key={contract.id}>
        <th scope="row"><Link href={`/admin/vendor-contracts/${contract.id}`}>{contract.title}</Link><div><small>{contract.number}</small></div></th>
        <td>{t(vendorContractStatuses[contract.status])}</td><td className="numeric">{contract.value_cents ? usd(contract.value_cents) : <span className="muted">—</span>}</td></tr>)}</tbody></DataTable></Panel>}
    <h2>{t("Details")}</h2>
    {editable ? <VendorForm vendor={data} /> : <fieldset disabled className="read-only"><legend className="visually-hidden">{t("Vendor details (read-only)")}</legend><VendorForm vendor={data} /></fieldset>}
  </>;
}
