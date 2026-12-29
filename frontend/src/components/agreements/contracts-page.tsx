import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Clock3, FileSignature, FileText, Plus, Search, Tags } from "lucide-react";
import { ContractCharts } from "./contract-charts";
import { ContractsTable } from "./contracts-table";
import { FilterPanel } from "@/components/filter-panel";
import { TagFilter } from "@/components/tags/tag-filter";
import { Button, buttonClass, Panel } from "@/components/ui";
import { crmApi, early, getT, requirePermission } from "@/lib/api";
import { agreementBase, type Agreement, type AgreementOptions, type ContractSummary, type FieldColumn } from "@/lib/agreements";
import { contractQuery, contractStates, filterParams, filtersOn, listSorts, readFilters, signatureStates, type ListFilters } from "@/lib/contract-list";
import { can, type Page } from "@/lib/crm";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { todayInNewYork } from "@/lib/sales";

type Params = Record<string, string | string[] | undefined>;

/** Contracts, laid out like the legacy page: counters, buttons, charts, then the full table. */
export async function ContractsPage({ params }: { params: Params }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const base = agreementBase.contract;
  const prefs = readPrefs((await cookies()).get(prefsCookie("contract"))?.value, listSorts);
  const asked = readFilters(params);
  // Contracts that end first are on top until this person sorts otherwise.
  const filters: ListFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "ends_on", dir: prefs.sort ? prefs.dir : "asc" };
  const per = readPer(params, prefs), page = readPage(params);
  const query = contractQuery(filters);
  Object.entries({ kind: "contract", page: String(page), per_page: String(per), with_fields: "1" }).forEach(([name, value]) => query.set(name, value));
  early("/record-tags?record_type=agreements");
  const [records, summary, types, staff] = await Promise.all([
    crmApi<Page<Agreement> & { fields?: FieldColumn[] }>(`/agreements?${query}`),
    crmApi<{ data: ContractSummary }>("/contracts/summary").then((result) => result.data),
    crmApi<{ data: { id: number; name: string }[] }>("/contract-types").then((result) => result.data),
    crmApi<{ data: AgreementOptions }>("/contracts/options?kind=contract").then((result) => result.data.staff ?? []).catch(() => [{ id: user.id, name: user.name }]),
  ]);
  const canManage = can(user, "sales.manage");
  const counters: { state: "active" | "expired" | "expiring" | "recent"; tone: string }[] = [{ state: "active", tone: "blue" }, { state: "expired", tone: "red" }, { state: "expiring", tone: "gold" }, { state: "recent", tone: "green" }];
  const active = filtersOn(asked);
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Contracts")}</h1></div></div>
    <nav className="contract-counters" aria-label={t("Contract summary")}>
      {counters.map(({ state, tone }) => <Link key={state} href={asked.state === state ? base : `${base}?state=${state}`} aria-current={asked.state === state ? "page" : undefined}><strong>{summary.counts[state]}</strong><span className={`ink-${tone}`}>{t(contractStates[state])}</span></Link>)}
      {user.role === "admin" ? <Link href="/admin/trash?type=agreement"><strong>{summary.counts.trash}</strong><span className="ink-gray">{t("Trash")}</span></Link>
        : <div><strong>{summary.counts.trash}</strong><span className="ink-gray">{t("Trash")}</span></div>}
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        {canManage && <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New contract")}</Link>}
        <Link href="/admin/agreements/templates?kind=contract" className={buttonClass()}><FileText size={16} aria-hidden="true" />{t("Templates")}</Link>
        <Link href="/admin/contracts/types" className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Contract types")}</Link>
        {summary.counts.waiting > 0 && <Link href={asked.state === "waiting" ? base : `${base}?state=waiting`} className={buttonClass()} aria-current={asked.state === "waiting" ? "page" : undefined}><Clock3 size={16} aria-hidden="true" />{t("Awaiting signature")} <span className="count">{summary.counts.waiting}</span></Link>}
      </span>
      <FilterPanel list="contract" base={base} count={active}>
        <form action={base} className="contract-filters">
          {asked.q && <input type="hidden" name="q" value={asked.q} />}
          {asked.customer && <input type="hidden" name="customer" value={asked.customer} />}{asked.lead && <input type="hidden" name="lead" value={asked.lead} />}{asked.project && <input type="hidden" name="project" value={asked.project} />}
          <div className="form-grid">
            <label className="field">{t("Status")}<select name="state" defaultValue={asked.state}><option value="">{t("Any")}</option>{Object.entries(contractStates).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <label className="field">{t("Signature")}<select name="signature" defaultValue={asked.signature}><option value="">{t("Any")}</option>{Object.entries(signatureStates).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <label className="field">{t("Year it starts")}<input name="year" inputMode="numeric" pattern="(199|20\d)\d" maxLength={4} defaultValue={asked.year} placeholder={todayInNewYork().slice(0, 4)} /></label>
            <span className="field-pair"><label className="field">{t("Starts from")}<input type="date" name="starts_from" defaultValue={asked.starts_from} /></label><label className="field">{t("to")}<input type="date" name="starts_to" defaultValue={asked.starts_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Ends from")}<input type="date" name="ends_from" defaultValue={asked.ends_from} /></label><label className="field">{t("to")}<input type="date" name="ends_to" defaultValue={asked.ends_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Value from ($)")}<input name="value_min" inputMode="decimal" maxLength={14} defaultValue={asked.value_min} /></label><label className="field">{t("to")}<input name="value_max" inputMode="decimal" maxLength={14} defaultValue={asked.value_max} /></label></span>
            {staff.length > 0 && <label className="field">{t("Assigned to")}<select name="assigned" defaultValue={asked.assigned}><option value="">{t("Anyone")}</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
            <TagFilter list="agreements" value={asked.tag} />
          </div>
          {types.length > 0 && <fieldset className="staff-picker"><legend>{t("Contract type")}</legend><div className="staff-options">{[...types, { id: 0, name: t("No type") }].map((type) => <label key={type.id} className="staff-option"><input type="checkbox" name="type" value={type.id} defaultChecked={asked.types.includes(type.id)} /> {type.name}</label>)}</div></fieldset>}
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={asked.q ? `${base}?q=${encodeURIComponent(asked.q)}` : base} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <ContractCharts types={summary.types} />
    <Panel className="contract-list" id="contracts">
      <ContractsTable rows={records.data} fields={records.fields ?? []} meta={records.meta} per={per} filters={filters} prefs={prefs} today={todayInNewYork()} canManage={canManage}
        exportHref={`/contract-export?${query}`}
        search={<form action={base} className="search-inline" role="search">
          {[...filterParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search contracts")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search subject, customer, type or number…")} /></label>
        </form>}
        empty={<div className="empty-state"><FileSignature size={28} aria-hidden="true" /><h3>{active || asked.q ? t("Nothing matches") : t("No contracts yet")}</h3>
          <p>{active || asked.q ? <Link href={base}>{t("Show all of them")}</Link> : canManage && <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New contract")}</Link>}</p></div>} />
    </Panel>
  </div>;
}
