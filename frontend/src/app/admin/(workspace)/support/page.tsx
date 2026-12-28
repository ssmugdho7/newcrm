import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { MessageSquare, MessageSquareText, Plus, Search, UsersRound } from "lucide-react";
import { FilterPanel } from "@/components/filter-panel";
import { TicketsTable } from "@/components/support/tickets-table";
import { Button, buttonClass, Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import { prefsCookie, readPage, readPer, readPrefs, type ListMeta } from "@/lib/list-view";
import type { TagUse } from "@/lib/record-tags";
import { ticketPriorities, ticketStatuses, type DepartmentOption, type Status, type SupportService, type TicketRow } from "@/lib/support";
import { readTicketFilters, ticketFiltersOn, ticketParams, ticketQuery, ticketSorts, ticketStates, type TicketFilters, type TicketState, type TicketSummary } from "@/lib/ticket-list";

export const generateMetadata = translatedTitle("Support tickets");
const base = "/admin/support";
const tones: Record<Status, string> = { open: "red", in_progress: "green", awaiting_customer: "blue", on_hold: "gold", closed: "gray" };

/** Support tickets, laid out like the legacy page: how many are in each status, then the full table. */
export default async function Support({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const [user, params] = await Promise.all([requireUser("staff"), searchParams]);
  const prefs = readPrefs((await cookies()).get(prefsCookie("ticket"))?.value, ticketSorts);
  const asked = readTicketFilters(params);
  // The ones that changed last come first, until this person sorts otherwise.
  const filters: TicketFilters = asked.sort || !prefs.sort ? asked : { ...asked, sort: prefs.sort, dir: prefs.dir };
  const per = readPer(params, prefs), list = ticketQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per) }).forEach(([name, value]) => list.set(name, value));
  const [summary, records, departments, services, staff, tags] = await Promise.all([
    crmApi<{ data: TicketSummary }>("/support/tickets/summary").then((result) => result.data),
    crmApi<{ data: TicketRow[]; meta: ListMeta }>(`/support/tickets?${list}`),
    crmApi<{ data: DepartmentOption[] }>("/support/departments").then((result) => result.data),
    crmApi<{ data: SupportService[] }>("/support/services").then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    crmApi<{ data: TagUse[] }>("/record-tags?record_type=ticket").then((result) => result.data.map(({ tag }) => tag)).catch(() => []),
  ]);
  const at = (next: Partial<TicketFilters>) => { const query = ticketParams(next); return query.size ? `${base}?${query}` : base; };
  const active = ticketFiltersOn(asked), filtered = active > 0 || Boolean(asked.q || asked.state || asked.status || asked.customer || asked.project);
  const manage = can(user, "support.manage");
  const shortcuts = (Object.keys(ticketStates) as TicketState[]).filter((state) => summary.states[state] > 0 || asked.state === state);
  const pick = (name: keyof TicketFilters, label: string, options: [string | number, string][]) => options.length > 0 && <label className="field">{label}<select name={name} defaultValue={asked[name]}><option value="">{t("Any")}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Support tickets")}</h1></div></div>
    {params.saved === "deleted" && <p className="notice success" role="status">{t("Ticket moved to Trash.")}</p>}
    <nav className="contract-counters" aria-label={t("Tickets by status")}>{(Object.keys(ticketStatuses) as Status[]).map((status) =>
      <Link key={status} href={at({ status })} aria-current={asked.status === status ? "page" : undefined}><strong>{summary.statuses[status] ?? 0}</strong><span className={`ink-${tones[status]}`}>{t(ticketStatuses[status])}</span></Link>)}</nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        {manage && <Link className={buttonClass({ variant: "primary" })} href={`${base}/new`}><Plus size={16} aria-hidden="true" />{t("New ticket")}</Link>}
        <Link className={buttonClass()} href={`${base}/departments`}><UsersRound size={16} aria-hidden="true" />{t("Departments and services")}</Link>
        <Link className={buttonClass()} href={`${base}/replies`}><MessageSquareText size={16} aria-hidden="true" />{t("Saved replies")}</Link>
      </span>
      <FilterPanel list="ticket" base={base} count={active}>
        <form action={base} className="contract-filters">
          {(["q", "status", "state", "sort", "dir", "customer", "project"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          <div className="form-grid">
            {pick("priority", t("Priority"), Object.entries(ticketPriorities).map(([value, label]) => [value, t(label)]))}
            {pick("department", t("Department"), departments.map(({ id, name }) => [id, name]))}
            {pick("service", t("Service"), services.map(({ id, name }) => [id, name]))}
            {pick("member", t("Assigned to"), staff.map(({ id, name }) => [id, name]))}
            {pick("tag", t("Tag"), [...new Set([...(asked.tag ? [asked.tag] : []), ...tags])].map((tag) => [tag, tag]))}
            <span className="field-pair"><label className="field">{t("Created from")}<input type="date" name="from" defaultValue={asked.from} /></label><label className="field">{t("to")}<input type="date" name="to" defaultValue={asked.to} /></label></span>
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q, status: asked.status, state: asked.state })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="status-chips no-print" aria-label={t("Show")}>
      <Link href={base} aria-current={!filtered ? "page" : undefined}><strong>{summary.total}</strong>{t("Every ticket")}</Link>
      {shortcuts.map((state) => <Link key={state} href={at({ state })} aria-current={asked.state === state ? "page" : undefined}><strong>{summary.states[state]}</strong>{t(ticketStates[state])}</Link>)}
    </nav>
    <Panel className="contract-list">
      <TicketsTable rows={records.data} departments={departments} services={services} staff={staff} tags={tags} meta={records.meta} per={per} filters={filters} prefs={prefs} manage={manage} customers={can(user, "customers.manage")}
        search={<form action={base} className="search-inline" role="search">
          {[...ticketParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search tickets")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search subject, number or customer…")} /></label>
        </form>}
        empty={<div className="empty-state"><MessageSquare size={28} aria-hidden="true" /><h3>{t("No tickets found")}</h3>
          <p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : t("Support requests will appear here.")}</p></div>} />
    </Panel>
  </div>;
}
