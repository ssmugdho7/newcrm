import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Plus, ReceiptText, Repeat, Search, Settings2, Tags } from "lucide-react";
import { SalesTable } from "./sales-table";
import { FilterPanel } from "@/components/filter-panel";
import { TagFilter } from "@/components/tags/tag-filter";
import { Button, buttonClass, Panel } from "@/components/ui";
import { crmApi, early, getT, requirePermission } from "@/lib/api";
import { can, type Page, type StaffMember } from "@/lib/crm";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { salesBase, salesPlural, usd, type SalesDocument, type SalesKind } from "@/lib/sales";
import { kindStates, readSalesFilters, salesFiltersOn, salesParams, salesQuery, salesSorts, salesStates, stateTones, type SalesFilters, type SalesSummary } from "@/lib/sales-list";

const create: Record<SalesKind, string> = { estimate: "New estimate", invoice: "New invoice", credit_note: "New credit note" };
const search: Record<SalesKind, string> = { estimate: "Search estimates", invoice: "Search invoices", credit_note: "Search credit notes" };
const none: Record<SalesKind, string> = { estimate: "No estimates yet", invoice: "No invoices yet", credit_note: "No credit notes yet" };

/** Estimates, invoices or credit notes, laid out like the legacy pages: counters, money, buttons, then the full table. */
export async function SalesPage({ kind, params }: { kind: SalesKind; params: Record<string, string | string[] | undefined> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const base = salesBase[kind];
  const prefs = readPrefs((await cookies()).get(prefsCookie(kind))?.value, salesSorts);
  const asked = readSalesFilters(kind, params);
  // The newest are on top until this person sorts otherwise.
  const filters: SalesFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "issue_date", dir: prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs);
  const query = salesQuery(kind, filters);
  query.set("page", String(readPage(params)));
  query.set("per_page", String(per));
  early("/record-tags?record_type=sales");
  const [records, summary, team] = await Promise.all([
    crmApi<Page<SalesDocument>>(`/sales/documents?${query}`),
    crmApi<{ data: SalesSummary }>(`/sales/summary?kind=${kind}${asked.year ? `&year=${asked.year}` : ""}`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
  ]);
  const canManage = can(user, "sales.manage");
  const active = salesFiltersOn(asked);
  const go = (state: string) => { const next = salesParams({ ...(asked.year ? { year: asked.year } : {}), ...(asked.state === state ? {} : { state }) }); return next.size ? `${base}?${next}` : base; };
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t(salesPlural[kind])}</h1></div></div>
    {summary.money && <nav className="contract-counters money-counters" aria-label={t("Invoice money")}>
      <Link href={go("unpaid_any")} aria-current={asked.state === "unpaid_any" ? "page" : undefined}><strong>{usd(summary.money.outstanding_cents)}</strong><span className="ink-red">{t("Outstanding")}</span></Link>
      <Link href={go("overdue")}><strong>{usd(summary.money.past_due_cents)}</strong><span className="ink-gold">{t("Past due")}</span></Link>
      <Link href={go("paid")}><strong>{usd(summary.money.paid_cents)}</strong><span className="ink-green">{t("Paid")}</span></Link>
    </nav>}
    <nav className="contract-counters" aria-label={t("Totals by status")}>
      {summary.states.map(({ state, count, total_cents }) => {
        const share = summary.total ? count / summary.total * 100 : 0;
        return <Link key={state} className="share-counter" href={go(state)} aria-current={asked.state === state ? "page" : undefined} title={usd(total_cents)}>
          <span className={`ink-${stateTones[state]}`}>{t(salesStates[state])}</span><strong>{count} / {summary.total}</strong><small className="muted">{share.toFixed(share % 1 ? 1 : 0)}%</small>
          <span className={`share-bar ink-${stateTones[state]}`} aria-hidden="true"><span style={{ width: `${share}%` }} /></span></Link>;
      })}
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        {canManage && <Link href={`/admin/sales/new?kind=${kind}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t(create[kind])}</Link>}
        {kind === "invoice" && <><Link href="/admin/payments" className={buttonClass()}><ReceiptText size={16} aria-hidden="true" />{t("Payments")}</Link>
          <Link href={go("recurring")} className={buttonClass()} aria-current={asked.state === "recurring" ? "page" : undefined}><Repeat size={16} aria-hidden="true" />{t("Repeating invoices")}</Link></>}
        {kind !== "credit_note" && <Link href="/admin/sales/items" className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Price list")}</Link>}
        <Link href="/admin/sales/settings" className={buttonClass()}><Settings2 size={16} aria-hidden="true" />{t("Sales settings")}</Link>
      </span>
      <FilterPanel list={kind} base={base} count={active}>
        <form action={base} className="contract-filters">
          {asked.q && <input type="hidden" name="q" value={asked.q} />}{asked.customer && <input type="hidden" name="customer" value={asked.customer} />}{asked.project && <input type="hidden" name="project" value={asked.project} />}
          <div className="form-grid">
            <label className="field">{t("Status")}<select name="state" defaultValue={asked.state}><option value="">{t("Any")}</option>{kindStates[kind].map((state) => <option key={state} value={state}>{t(salesStates[state])}</option>)}</select></label>
            <label className="field">{t("Year")}<select name="year" defaultValue={asked.year}><option value="">{t("Any")}</option>{[...new Set([...summary.years, ...(asked.year ? [Number(asked.year)] : [])])].map((year) => <option key={year}>{year}</option>)}</select></label>
            <label className="field">{t("Sale agent")}<select name="agent" defaultValue={asked.agent}><option value="">{t("Any")}</option>{team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <span className="field-pair"><label className="field">{t("Date from")}<input type="date" name="issued_from" defaultValue={asked.issued_from} /></label><label className="field">{t("to")}<input type="date" name="issued_to" defaultValue={asked.issued_to} /></label></span>
            {kind !== "credit_note" && <span className="field-pair"><label className="field">{kind === "invoice" ? t("Due from") : t("Valid until, from")}<input type="date" name="due_from" defaultValue={asked.due_from} /></label><label className="field">{t("to")}<input type="date" name="due_to" defaultValue={asked.due_to} /></label></span>}
            <span className="field-pair"><label className="field">{t("Total from ($)")}<input name="value_min" inputMode="decimal" maxLength={14} defaultValue={asked.value_min} /></label><label className="field">{t("to")}<input name="value_max" inputMode="decimal" maxLength={14} defaultValue={asked.value_max} /></label></span>
            <TagFilter list="sales" value={asked.tag} />
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={asked.q ? `${base}?q=${encodeURIComponent(asked.q)}` : base} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <Panel className="contract-list">
      <SalesTable kind={kind} rows={records.data} meta={records.meta} per={per} filters={filters} prefs={prefs} canManage={canManage}
        search={<form action={base} className="search-inline" role="search">
          {[...salesParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t(search[kind])}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search title, customer, number or reference…")} /></label>
        </form>}
        empty={<div className="empty-state"><ReceiptText size={28} aria-hidden="true" /><h3>{active || asked.q ? t("Nothing matches") : t(none[kind])}</h3>
          <p>{active || asked.q ? <Link href={base}>{t("Show all of them")}</Link> : canManage && <Link href={`/admin/sales/new?kind=${kind}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t(create[kind])}</Link>}</p></div>} />
    </Panel>
  </div>;
}
