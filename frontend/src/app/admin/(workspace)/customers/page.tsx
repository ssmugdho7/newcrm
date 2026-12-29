import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { ContactRound, FileUp, Plus, Search, Tags, UsersRound } from "lucide-react";
import { CustomersTable } from "@/components/customers/customers-table";
import type { CustomerGroup } from "@/components/customers/assignments";
import { FilterPanel } from "@/components/filter-panel";
import { TagFilter } from "@/components/tags/tag-filter";
import { Button, buttonClass, Panel } from "@/components/ui";
import { crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type Page, type StaffMember } from "@/lib/crm";
import { customerFiltersOn, customerHas, customerHasSales, customerParams, customerQuery, customerSorts, customerStates, moneyStates, readCustomerFilters, type CustomerFields, type CustomerFilters, type CustomerRow, type CustomerState, type CustomerSummary } from "@/lib/customer-list";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Customers");
const base = "/admin/customers";

/** Customers, laid out like the legacy page: counters, buttons, groups of customers, then the full table. */
export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const viewer = await requirePermission("customers.manage");
  const sales = can(viewer, "sales.view");
  const params = await searchParams;
  const prefs = readPrefs((await cookies()).get(prefsCookie("customer"))?.value, customerSorts);
  const asked = readCustomerFilters(params, viewer.id, sales);
  // A to Z until this person sorts otherwise.
  const usual = prefs.sort && (sales || !["balance", "billed"].includes(prefs.sort)) ? prefs.sort : "name";
  const filters: CustomerFilters = asked.sort ? asked : { ...asked, sort: usual, dir: usual === prefs.sort ? prefs.dir : "asc" };
  const per = readPer(params, prefs);
  const list = customerQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per), details: "1" }).forEach(([name, value]) => list.set(name, value));
  early("/record-tags?record_type=customer");
  const [summary, records, groups, staff] = await Promise.all([
    crmApi<{ data: CustomerSummary }>("/customers/summary").then((result) => result.data),
    crmApi<Page<CustomerRow> & { fields?: CustomerFields }>(`/customers?${list}`),
    crmApi<{ data: CustomerGroup[] }>("/customer-groups").then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
  ]);
  const at = (next: Partial<CustomerFilters>) => { const query = customerParams(next); return query.size ? `${base}?${query}` : base; };
  const active = customerFiltersOn(asked), filtered = active > 0 || Boolean(asked.q || asked.state);
  const counter = (href: string, on: boolean, value: string | number, label: string, tone: string) => <Link href={on ? base : href} aria-current={on ? "page" : undefined}><strong>{value}</strong><span className={`ink-${tone}`}>{label}</span></Link>;
  const shown = (Object.keys(customerStates) as CustomerState[]).filter((state) => state !== "active" && (sales || !moneyStates.includes(state)));
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Customers")}</h1></div></div>
    {params.saved === "deleted" && <p className="notice success" role="status">{t("Customer deleted.")}</p>}
    <nav className={`contract-counters${summary.money ? "" : " few-counters"}`} aria-label={t("Customer summary")}>
      {counter(at({ state: "active" }), asked.state === "active", `${summary.states.active ?? 0} / ${summary.total}`, t("Active customers"), "blue")}
      {summary.money && counter(at({ has: "invoice", sort: "billed", dir: "desc" }), asked.has === "invoice" && asked.sort === "billed", usd(summary.money.billed_cents), t("Billed"), "green")}
      {summary.money && counter(at({ has: "unpaid_invoice", sort: "balance", dir: "desc" }), asked.has === "unpaid_invoice", usd(summary.money.balance_cents), t("Balance due"), "red")}
      {counter(at({ has: "active_project" }), asked.has === "active_project", summary.active_projects, t("Active projects"), "gold")}
      <Link href={`${base}/contacts?state=signed_in&sort=last_login_at&dir=desc`}><strong>{summary.signed_in_today} / {summary.contacts}</strong><span className="ink-gray">{t("Contacts signed in today")}</span></Link>
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New customer")}</Link>
        <Link href={`${base}/import`} className={buttonClass()}><FileUp size={16} aria-hidden="true" />{t("Import customers")}</Link>
        <Link href={`${base}/contacts`} className={buttonClass()}><ContactRound size={16} aria-hidden="true" />{t("Contacts")}</Link>
        <Link href={`${base}/groups`} className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Groups")}</Link>
      </span>
      <FilterPanel list="customer" base={base} count={active}>
        <form action={base} className="contract-filters">
          {(["q", "state"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          <div className="form-grid">
            <label className="field">{t("Group")}<select name="group" defaultValue={asked.group}><option value="">{t("All groups")}</option>{groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="field">{t("Account manager")}<select name="manager" defaultValue={asked.manager}><option value="">{t("Anyone")}</option><option value={viewer.id}>{t("Me")}</option>{staff.filter(({ id }) => id !== viewer.id).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="field">{t("Has")}<select name="has" defaultValue={asked.has}><option value="">{t("Any")}</option>{Object.entries({ ...customerHas, ...(sales ? customerHasSales : {}) }).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <label className="field">{t("City, state, ZIP or street")}<input name="place" maxLength={100} defaultValue={asked.place} /></label>
            <span className="field-pair"><label className="field">{t("Created from")}<input type="date" name="created_from" defaultValue={asked.created_from} /></label><label className="field">{t("to")}<input type="date" name="created_to" defaultValue={asked.created_to} /></label></span>
            <TagFilter list="customer" value={asked.tag} />
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q, state: asked.state })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="segmented no-print" aria-label={t("Show")}>
      <Link href={at({ ...asked, state: "" })} aria-current={asked.state === "" ? "page" : undefined}>{t("All")} <span className="count">{summary.total}</span></Link>
      {shown.map((state) => <Link key={state} href={at({ ...asked, state })} aria-current={asked.state === state ? "page" : undefined}>{t(customerStates[state])} <span className={`count${state === "past_due" && summary.states[state] ? " alert" : ""}`}>{summary.states[state] ?? 0}</span></Link>)}
    </nav>
    <Panel className="contract-list">
      <CustomersTable rows={records.data} fields={records.fields ?? []} groups={groups.map(({ id, name }) => ({ id, name }))} meta={records.meta} per={per} filters={filters} prefs={prefs} sales={sales}
        search={<form action={base} className="search-inline" role="search">
          {[...customerParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search customers")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search name, contact, email or phone…")} /></label>
        </form>}
        empty={<div className="empty-state"><UsersRound size={28} aria-hidden="true" /><h3>{filtered ? t("Nothing matches") : t("No customers yet")}</h3>
          <p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New customer")}</Link>}</p></div>} />
    </Panel>
  </div>;
}
