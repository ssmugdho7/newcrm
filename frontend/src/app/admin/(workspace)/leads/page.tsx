import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Columns3, FileInput, List, Plus, Search, Settings2, Upload, UsersRound } from "lucide-react";
import { FilterPanel } from "@/components/filter-panel";
import { leadCard } from "@/components/leads/lead-card";
import { LeadsTable } from "@/components/leads/leads-table";
import { StatusBoard } from "@/components/status-board";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type Lead, type Page, type StaffMember } from "@/lib/crm";
import { leadFiltersOn, leadParams, leadQuery, leadSorts, leadStates, readLeadFilters, type LeadFields, type LeadFilters, type LeadState, type LeadSummary } from "@/lib/lead-list";
import { moveLead } from "@/lib/lead-actions";
import { statusPill, usdWhole } from "@/lib/leads";
import { leadCatalog } from "@/lib/leads-server";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { requestTime } from "@/lib/work";

export const generateMetadata = translatedTitle("Leads");
const base = "/admin/leads";
const boardCards = 25;

/** Leads, laid out like the legacy page: how many are in each status, then the full table or the board. */
export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const [user, params] = await Promise.all([requireUser("staff"), searchParams]);
  const board = params.view === "board";
  const prefs = readPrefs((await cookies()).get(prefsCookie("lead"))?.value, leadSorts);
  const asked = readLeadFilters(params);
  // Newest first until this person sorts otherwise.
  const filters: LeadFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "number", dir: prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs);
  const list = leadQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per) }).forEach(([name, value]) => list.set(name, value));
  early("/lead-catalog", !board && `/leads?${list}`, "/leads/summary", "/staff");
  const catalog = await leadCatalog();
  const filtersOnBoard: LeadFilters = { ...asked, status: "" };
  const [summary, staff, records, columns] = await Promise.all([
    crmApi<{ data: LeadSummary }>("/leads/summary").then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    board ? null : crmApi<Page<Lead> & { fields: LeadFields }>(`/leads?${list}`),
    // One request per status keeps the board on the same visibility rules as the list.
    board ? Promise.all(catalog.statuses.map(async ({ key, name }) => {
      const query = leadQuery({ ...filtersOnBoard, status: key });
      query.set("per_page", String(boardCards));
      const { data, meta } = await crmApi<Page<Lead>>(`/leads?${query}`);
      return { key, name, leads: data, total: meta.total };
    })) : null,
  ]);
  const at = (next: Partial<LeadFilters>, keep = true) => { const query = leadParams(next); if (board && keep) query.set("view", "board"); return query.size ? `${base}?${query}` : base; };
  const active = leadFiltersOn(asked), filtered = active > 0 || Boolean(asked.q || asked.state || asked.status);
  const counts = new Map(summary.statuses.map((status) => [status.key, status]));
  const share = (count: number) => summary.total ? `${count} (${Math.round(count / summary.total * 100)}%)` : count;
  const shortcuts = (["mine", "unassigned", "cold", "public", "junk"] as LeadState[]).filter((state) => summary.states[state] > 0 || asked.state === state);
  const now = requestTime();
  const plain = !filtered && board;
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Leads")}</h1></div></div>
    {params.created === "1" && <p className="notice success" role="status">{t("Lead created successfully.")}</p>}
    {params.saved === "deleted" && <p className="notice success" role="status">{t("Lead moved to Trash.")}</p>}
    <div className="contract-tools no-print">
      <span className="heading-actions">
        <Link className={buttonClass({ variant: "primary" })} href={`${base}/new`}><Plus size={16} aria-hidden="true" />{t("New lead")}</Link>
        {board ? <Link href={at(asked, false)} className={buttonClass()}><List size={16} aria-hidden="true" />{t("Show as a list")}</Link>
          : <Link href={`${base}?${new URLSearchParams([...leadParams(filtersOnBoard), ["view", "board"]])}`} className={buttonClass()}><Columns3 size={16} aria-hidden="true" />{t("Show as a board")}</Link>}
        {user.role === "admin" && <><Link className={buttonClass()} href={`${base}/import`}><Upload size={16} aria-hidden="true" />{t("Import")}</Link>
          <Link className={buttonClass()} href="/admin/lead-settings"><Settings2 size={16} aria-hidden="true" />{t("Statuses")}</Link>
          <Link className={buttonClass()} href="/admin/lead-forms"><FileInput size={16} aria-hidden="true" />{t("Web forms")}</Link></>}
      </span>
      <FilterPanel list="lead" base={base} count={active}>
        <form action={base} className="contract-filters">
          {(["q", "state", "status", "sort", "dir"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          {board && <input type="hidden" name="view" value="board" />}
          <div className="form-grid">
            <label className="field">{t("Assigned to")}<select name="member" defaultValue={asked.member}><option value="">{t("Anyone")}</option><option value={user.id}>{t("Me")}</option>{staff.filter(({ id }) => id !== user.id).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="field">{t("Source")}<select name="source" defaultValue={asked.source}><option value="">{t("Any")}</option>{catalog.sources.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}</select></label>
            <label className="field">{t("City, state, ZIP code or street")}<input name="place" defaultValue={asked.place} maxLength={100} autoComplete="off" /></label>
            {(summary.tags.length > 0 || asked.tag) && <label className="field">{t("Tag")}<select name="tag" defaultValue={asked.tag}><option value="">{t("Any tag")}</option>{[...new Set([...(asked.tag ? [asked.tag] : []), ...summary.tags])].map((tag) => <option key={tag} value={tag}>{tag}</option>)}</select></label>}
            <span className="field-pair"><label className="field">{t("Value from ($)")}<input name="value_from" inputMode="decimal" pattern="\d{1,9}(\.\d{1,2})?" defaultValue={asked.value_from} /></label><label className="field">{t("to")}<input name="value_to" inputMode="decimal" pattern="\d{1,9}(\.\d{1,2})?" defaultValue={asked.value_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Created from")}<input type="date" name="created_from" defaultValue={asked.created_from} /></label><label className="field">{t("to")}<input type="date" name="created_to" defaultValue={asked.created_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Last contact from")}<input type="date" name="contacted_from" defaultValue={asked.contacted_from} /></label><label className="field">{t("to")}<input type="date" name="contacted_to" defaultValue={asked.contacted_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Assigned from")}<input type="date" name="assigned_from" defaultValue={asked.assigned_from} /></label><label className="field">{t("to")}<input type="date" name="assigned_to" defaultValue={asked.assigned_to} /></label></span>
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q, state: asked.state, status: asked.status })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="status-chips no-print" aria-label={t("Show")}>
      <Link href={at({ ...asked, status: "", state: "" })} aria-current={!asked.status && !asked.state ? "page" : undefined}><strong>{summary.states.current}</strong>{t(leadStates.current)}</Link>
      {shortcuts.map((state) => <Link key={state} href={at({ ...asked, state, status: "" })} aria-current={asked.state === state ? "page" : undefined}><strong>{summary.states[state]}</strong>{t(leadStates[state])}</Link>)}
      {!board && catalog.statuses.map((status) => <Link key={status.key} href={at({ ...asked, status: status.key, state: "" })} aria-current={asked.status === status.key ? "page" : undefined}><strong>{status.outcome === "lost" ? share(counts.get(status.key)?.count ?? 0) : counts.get(status.key)?.count ?? 0}</strong><span className="status-dot" style={{ background: status.color }} aria-hidden="true" />{status.name}</Link>)}
    </nav>
    {columns && <>
      <form action={base} className="board-search search-inline" role="search">
        <input type="hidden" name="view" value="board" />{[...leadParams({ ...filtersOnBoard, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search leads")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search leads…")} /></label>
        <label className="field compact-field"><span className="visually-hidden">{t("Sort by")}</span><select name="sort" defaultValue={asked.sort ?? "number"}>{([["number", "Newest first"], ["last_contacted_at", "Last contact"], ["value", "Lead value"], ["name", "Name"]] as const).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
        <Button size="compact">{t("Apply")}</Button>
      </form>
      <StatusBoard key={columns.map(({ leads }) => leads.map((lead) => `${lead.id}:${lead.status}`).join()).join("|")} label={t("Leads by status")} dropText={t("Drop a lead here")} move={moveLead}
        columns={columns.map(({ key, name, leads, total }) => ({ key, name, total, pill: statusPill(catalog, key), cards: leads.map((lead) => leadCard(lead, catalog, now, t)), sum: plain && counts.get(key)?.value_cents ? usdWhole(counts.get(key)!.value_cents) : undefined, moreHref: `${base}?${leadParams({ ...filtersOnBoard, status: key })}` }))} />
    </>}
    {records && <Panel className="contract-list">
      <LeadsTable rows={records.data} fields={records.fields} catalog={catalog} staff={staff} tags={summary.tags} meta={records.meta} per={per} filters={filters} prefs={prefs} now={now} canDelete={can(user, "leads.delete")} canConvert={can(user, "customers.manage")}
        search={<form action={base} className="search-inline" role="search">
          {[...leadParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search leads")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search leads…")} /></label>
        </form>}
        empty={<div className="empty-state"><UsersRound size={28} aria-hidden="true" /><h3>{filtered ? t("Nothing matches") : t("No leads to show")}</h3>
          <p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : t("New leads will appear here.")}</p></div>} />
    </Panel>}
  </div>;
}
