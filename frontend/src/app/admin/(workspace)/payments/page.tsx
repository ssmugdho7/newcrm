import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Banknote, Search } from "lucide-react";
import { FilterPanel } from "@/components/filter-panel";
import { PaymentsTable } from "@/components/sales/payments-table";
import { Button, buttonClass, Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { prefsCookie, readPage, readPer, readPrefs, type ListMeta } from "@/lib/list-view";
import { paymentMethodLabels, usd } from "@/lib/sales";
import { paymentParams, readPaymentFilters, type PaymentRow } from "@/lib/sales-list";

export const generateMetadata = translatedTitle("Payments");
const base = "/admin/payments";

/** Every payment recorded on an invoice, newest first. */
export default async function Payments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  await requirePermission("sales.view");
  const params = await searchParams;
  const filters = readPaymentFilters(params, Object.keys(paymentMethodLabels));
  const prefs = readPrefs((await cookies()).get(prefsCookie("payment"))?.value, []);
  const per = readPer(params, prefs);
  const query = paymentParams(filters);
  query.set("page", String(readPage(params)));
  query.set("per_page", String(per));
  const { data, meta } = await crmApi<{ data: PaymentRow[]; meta: ListMeta & { amount_cents: number } }>(`/sales/payments?${query}`);
  const active = [filters.method, filters.from || filters.to, filters.customer].filter(Boolean).length;
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Payments")}</h1><p>{meta.total === 1 ? t("1 payment, {amount}.", { amount: usd(meta.amount_cents) }) : t("{count} payments, {amount} in all.", { count: meta.total, amount: usd(meta.amount_cents) })}</p></div></div>
    <div className="contract-tools no-print">
      <span className="heading-actions"><Link href="/admin/invoices?state=unpaid_any" className={buttonClass()}><Banknote size={16} aria-hidden="true" />{t("Invoices with money owed")}</Link></span>
      <FilterPanel list="payment" base={base} count={active}>
        <form action={base} className="contract-filters">
          {filters.q && <input type="hidden" name="q" value={filters.q} />}{filters.customer && <input type="hidden" name="customer" value={filters.customer} />}
          <div className="form-grid">
            <label className="field">{t("Method")}<select name="method" defaultValue={filters.method}><option value="">{t("Any")}</option>{Object.entries(paymentMethodLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
            <span className="field-pair"><label className="field">{t("Date from")}<input type="date" name="from" defaultValue={filters.from} /></label><label className="field">{t("to")}<input type="date" name="to" defaultValue={filters.to} /></label></span>
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={filters.q ? `${base}?q=${encodeURIComponent(filters.q)}` : base} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <Panel className="contract-list">
      <PaymentsTable rows={data} meta={meta} per={per} filters={filters} prefs={prefs}
        search={<form action={base} className="search-inline" role="search">
          {[...paymentParams({ ...filters, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search payments")}</span><input name="q" type="search" defaultValue={filters.q} maxLength={100} placeholder={t("Search invoice, customer or reference…")} /></label>
        </form>}
        empty={<div className="empty-state"><Banknote size={28} aria-hidden="true" /><h3>{active || filters.q ? t("Nothing matches") : t("No payments yet")}</h3><p>{active || filters.q ? <Link href={base}>{t("Show all of them")}</Link> : t("Open an invoice and choose Record payment.")}</p></div>} />
    </Panel>
  </div>;
}
