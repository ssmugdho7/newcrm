import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Plus, Search, Settings, StickyNote, Upload } from "lucide-react";
import { FilterPanel } from "@/components/filter-panel";
import { ColorSelect } from "@/components/notes/note-parts";
import { NotesTable } from "@/components/notes/notes-table";
import { CustomerFilter } from "@/components/notes/customer-filter";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { prefsCookie, readPage, readPer, readPrefs, type ListMeta } from "@/lib/list-view";
import { noteFiltersOn, noteParams, notePriorities, noteQuery, noteSorts, readNoteFilters, type NoteFilters, type NoteRow } from "@/lib/notes";
import { readNoteSetup } from "@/lib/notes-server";

export const generateMetadata = translatedTitle("Notes");
const base = "/admin/notes";

/** Every note this person may read, whatever it was written on (the legacy Notes module). */
export default async function NotesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const [viewer, params] = await Promise.all([requireUser("staff"), searchParams]);
  const prefs = readPrefs((await cookies()).get(prefsCookie("note"))?.value, noteSorts);
  const asked = readNoteFilters(params);
  // Newest first until this person sorts otherwise.
  const filters: NoteFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "date", dir: prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs), list = noteQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per) }).forEach(([name, value]) => list.set(name, value));
  const [setup, records, customer] = await Promise.all([
    readNoteSetup(),
    crmApi<{ data: NoteRow[]; meta: ListMeta }>(`/notes?${list}`),
    asked.customer ? crmApi<{ data: { id: number; name: string }[] }>(`/notes/records/customer?id=${asked.customer}`).then(({ data }) => data[0] ?? null).catch(() => null) : null,
  ]);
  const at = (next: Partial<NoteFilters>) => { const query = noteParams(next); return query.size ? `${base}?${query}` : base; };
  const active = noteFiltersOn(asked), filtered = active > 0 || Boolean(asked.q);
  const me = String(viewer.id);
  const chips: [string, Partial<NoteFilters>][] = [["My notes", { source: "personal_note" }], ["Written by me", { by: me }], ["Assigned to me", { assigned: me }], ["Urgent", { priority: "urgent" }]];
  const alone = (own: Partial<NoteFilters>) => active === 1 && Object.entries(own).every(([name, value]) => asked[name as keyof NoteFilters] === value);
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Notes")}</h1><p>{t("Every note you may read, in one list. Personal notes stay with you and the person they are assigned to.")}</p></div></div>
    {params.saved === "deleted" && <p className="notice success" role="status">{t("Note moved to Trash.")}</p>}
    <div className="contract-tools no-print">
      <span className="heading-actions"><Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New note")}</Link>
        <Link href={`${base}/import`} className={buttonClass()}><Upload size={16} aria-hidden="true" />{t("Import")}</Link>
        {viewer.role === "admin" && <Link href={`${base}/settings`} className={buttonClass()}><Settings size={16} aria-hidden="true" />{t("Settings")}</Link>}</span>
      <FilterPanel list="note" base={base} count={active}>
        <form action={base} className="contract-filters" key={noteParams(asked).toString()}>
          {(["q", "sort", "dir"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          <div className="form-grid">
            <span className="field-pair"><label className="field">{t("Date from")}<input type="date" name="from" defaultValue={asked.from} /></label><label className="field">{t("to")}<input type="date" name="to" defaultValue={asked.to} /></label></span>
            <label className="field">{t("Source")}<select name="source" defaultValue={asked.source}><option value="">{t("Any")}</option>{setup.sources.map(({ key, name }) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
            <label className="field">{t("Priority")}<select name="priority" defaultValue={asked.priority}><option value="">{t("Any")}</option>{Object.entries(notePriorities).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
            <label className="field">{t("Note type")}<select name="type" defaultValue={asked.type}><option value="">{t("Any")}</option>{setup.types.map(({ key, name }) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
            <ColorSelect name="color" label={t("Note color")} start={asked.color} own={setup.default_color} any={t("Any")} />
            <label className="field">{t("Created by")}<select name="by" defaultValue={asked.by}><option value="">{t("Anyone")}</option>{setup.staff.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
            <label className="field">{t("Assigned to")}<select name="assigned" defaultValue={asked.assigned}><option value="">{t("Anyone")}</option>{setup.staff.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
            <CustomerFilter start={customer} />
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="status-chips no-print" aria-label={t("Show")}><Link href={base} aria-current={!filtered ? "page" : undefined}>{t("Every note")}</Link>
      {chips.map(([name, own]) => <Link key={name} href={at(own)} aria-current={alone(own) ? "page" : undefined}>{t(name)}</Link>)}</nav>
    <Panel className="contract-list">
      <NotesTable rows={records.data} meta={records.meta} per={per} filters={filters} prefs={prefs}
        search={<form action={base} className="search-inline" role="search">
          {[...noteParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search notes")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search title and text…")} /></label></form>}
        empty={<div className="empty-state"><StickyNote size={28} aria-hidden="true" /><h3>{filtered ? t("No notes match") : t("No notes yet")}</h3><p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : t("Write the first one with New note.")}</p></div>} />
    </Panel>
  </div>;
}
