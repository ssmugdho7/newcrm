import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Columns3, FilePenLine, FileText, List, Plus, Search, Tags } from "lucide-react";
import { ProposalBoard } from "./proposal-board";
import { ProposalsTable } from "./proposals-table";
import { FilterPanel } from "@/components/filter-panel";
import { TagFilter } from "@/components/tags/tag-filter";
import { Button, buttonClass, Panel } from "@/components/ui";
import type { Agreement, FieldColumn } from "@/lib/agreements";
import { crmApi, early, getT, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { proposalFiltersOn, proposalInk, proposalParams, proposalQuery, proposalSorts, proposalStates, readProposalFilters, type ProposalColumn, type ProposalFilters, type ProposalSummary } from "@/lib/proposal-list";
import { usd } from "@/lib/sales";

const base = "/admin/proposals";

/** Proposals, laid out like the legacy page: counters, buttons, then the full table or the board. */
export async function ProposalsPage({ params }: { params: Record<string, string | string[] | undefined> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const board = params.view === "board";
  const prefs = readPrefs((await cookies()).get(prefsCookie("proposal"))?.value, proposalSorts);
  const asked = readProposalFilters(params);
  // The newest are on top until this person sorts otherwise.
  const filters: ProposalFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "number", dir: prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs);
  const list = proposalQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per), with_fields: "1" }).forEach(([name, value]) => list.set(name, value));
  early("/record-tags?record_type=agreements");
  const [summary, records, columns] = await Promise.all([
    crmApi<{ data: ProposalSummary }>(`/proposals/summary${asked.year ? `?year=${asked.year}` : ""}`).then((result) => result.data),
    board ? null : crmApi<Page<Agreement> & { fields?: FieldColumn[] }>(`/proposals?${list}`),
    board ? crmApi<{ data: ProposalColumn[] }>(`/proposals/board?${proposalQuery({ ...asked, state: "" })}`).then((result) => result.data) : null,
  ]);
  const canManage = can(user, "sales.manage");
  const active = proposalFiltersOn(board ? { ...asked, state: "" } : asked);
  const shownBy = summary.states.filter(({ state }) => state !== "expired").reduce((sum, { count }) => sum + count, 0);
  const at = (next: Partial<ProposalFilters>, view = "") => { const query = proposalParams(next, { view }); return query.size ? `${base}?${query}` : base; };
  const go = (state: string) => at({ year: asked.year, state: !board && asked.state === state ? "" : state });
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Proposals")}</h1></div></div>
    <nav className="contract-counters" aria-label={t("Totals by status")}>
      {summary.states.map(({ state, count, total_cents }) => {
        const share = shownBy ? count / shownBy * 100 : 0, ink = `ink-${proposalInk[state] ?? "gray"}`;
        return <Link key={state} className="share-counter" href={go(state)} aria-current={!board && asked.state === state ? "page" : undefined}>
          <span className={ink}>{t(proposalStates[state])}</span><strong>{count} / {shownBy}</strong><small className="muted">{usd(total_cents)}</small>
          <span className={`share-bar ${ink}`} aria-hidden="true"><span style={{ width: `${share}%` }} /></span></Link>;
      })}
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        {canManage && <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New proposal")}</Link>}
        <Link href={at({ ...asked, state: "" }, board ? "" : "board")} className={buttonClass()}>{board ? <List size={16} aria-hidden="true" /> : <Columns3 size={16} aria-hidden="true" />}{board ? t("Show as a list") : t("Show as a board")}</Link>
        <Link href="/admin/agreements/templates?kind=proposal" className={buttonClass()}><FileText size={16} aria-hidden="true" />{t("Templates")}</Link>
        <Link href="/admin/sales/items" className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Price list")}</Link>
      </span>
      <FilterPanel list="proposal" base={base} count={active}>
        <form action={base} className="contract-filters">
          {board && <input type="hidden" name="view" value="board" />}
          {(["q", "customer", "lead", "project"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          <div className="form-grid">
            {!board && <label className="field">{t("Status")}<select name="state" defaultValue={asked.state}><option value="">{t("Any")}</option>{Object.entries(proposalStates).map(([state, label]) => <option key={state} value={state}>{t(label)}</option>)}</select></label>}
            <label className="field">{t("Assigned to")}<select name="assigned" defaultValue={asked.assigned}><option value="">{t("Anyone")}</option><option value="0">{t("Nobody")}</option>{summary.team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="field">{t("Year")}<select name="year" defaultValue={asked.year}><option value="">{t("Any")}</option>{[...new Set([...summary.years, ...(asked.year ? [Number(asked.year)] : [])])].map((year) => <option key={year}>{year}</option>)}</select></label>
            <span className="field-pair"><label className="field">{t("Date from")}<input type="date" name="date_from" defaultValue={asked.date_from} /></label><label className="field">{t("to")}<input type="date" name="date_to" defaultValue={asked.date_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Total from ($)")}<input name="value_min" inputMode="decimal" maxLength={14} defaultValue={asked.value_min} /></label><label className="field">{t("to")}<input name="value_max" inputMode="decimal" maxLength={14} defaultValue={asked.value_max} /></label></span>
            <TagFilter list="agreements" value={asked.tag} />
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q }, board ? "board" : "")} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    {columns && <><form action={base} className="search-inline board-search no-print" role="search"><input type="hidden" name="view" value="board" />{searchKeeps(asked)}{searchBox(asked.q, t("Search proposals"), t("Search subject, customer or number…"))}</form>
      <ProposalBoard key={JSON.stringify(columns.map(({ count, proposals }) => [count, proposals.map(({ id, revision }) => [id, revision])]))} columns={columns} filters={asked} canManage={canManage} /></>}
    {records && <Panel className="contract-list">
      <ProposalsTable rows={records.data} fields={records.fields ?? []} meta={records.meta} per={per} filters={filters} prefs={prefs} canManage={canManage}
        search={<form action={base} className="search-inline" role="search">{searchKeeps(asked)}{searchBox(asked.q, t("Search proposals"), t("Search subject, customer or number…"))}</form>}
        empty={<div className="empty-state"><FilePenLine size={28} aria-hidden="true" /><h3>{active || asked.q ? t("Nothing matches") : t("No proposals yet")}</h3>
          <p>{active || asked.q ? <Link href={base}>{t("Show all of them")}</Link> : canManage && <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New proposal")}</Link>}</p></div>} />
    </Panel>}
  </div>;
}

/** The filters that stay on when somebody searches. */
const searchKeeps = (asked: ProposalFilters) => [...proposalParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
const searchBox = (value: string, label: string, hint: string) => <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{label}</span><input name="q" type="search" defaultValue={value} maxLength={100} placeholder={hint} /></label>;
