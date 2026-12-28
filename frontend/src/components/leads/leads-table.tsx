"use client";

import Link from "@/platform/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListChecks } from "lucide-react";
import { LeadBulkDialog } from "./lead-bulk-dialog";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { LeadStatusForm } from "@/components/lead-status-form";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Menu } from "@/components/menu";
import { Button } from "@/components/ui";
import { PhoneLinks } from "@/components/customers/customers-table";
import { formatDate, initials, type Lead, type StaffMember } from "@/lib/crm";
import { deleteLeads } from "@/lib/lead-actions";
import { leadParams, leadQuery, type LeadFields, type LeadFilters } from "@/lib/lead-list";
import { sourceName, statusName, statusPill, usdWhole, type LeadCatalog } from "@/lib/leads";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { formatDay } from "@/lib/sales";
import { timeAgo } from "@/lib/work";

type Props = {
  rows: Lead[]; fields: LeadFields; catalog: LeadCatalog; staff: StaffMember[]; tags: string[]; meta: ListMeta; per: number; filters: LeadFilters; prefs: ListPrefs;
  now: number; canDelete: boolean; canConvert: boolean; search: ReactNode; empty: ReactNode;
};
const base = "/admin/leads";
const dash = <span className="muted">—</span>;

/** The people on a record as small round initials, with their names for a screen reader. */
export function PeopleStack({ people }: { people: StaffMember[] }) {
  const names = people.map(({ name }) => name).join(", ");
  if (!people.length) return dash;
  return <span className="avatar-stack" title={names}>{people.slice(0, 5).map((person) => <span key={person.id} className={`avatar tone-${person.id % 5}`} aria-hidden="true">{initials(person.name)}</span>)}{people.length > 5 && <span className="avatar" aria-hidden="true">+{people.length - 5}</span>}<span className="visually-hidden">{names}</span></span>;
}

/** The legacy columns, in the legacy order. */
export function LeadsTable({ rows, fields, catalog, staff, tags, meta, per, filters, prefs, now, canDelete, canConvert, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ what: "delete" | "change"; rows: Lead[]; clear?: () => void } | null>(null);
  const columns: ListColumn<Lead>[] = [
    { id: "company", label: t("Company"), sort: "company", cell: (row) => row.company || dash },
    { id: "email", label: t("Email"), sort: "email", cell: (row) => row.email ? <a className="contact-email" href={`mailto:${row.email}`}>{row.email}</a> : dash },
    { id: "phone", label: t("Phone"), sort: "phone", cell: (row) => <PhoneLinks phone={row.phone} /> },
    { id: "value", label: t("Lead value"), sort: "value", numeric: true, cell: (row) => row.value_cents == null ? dash : usdWhole(row.value_cents) },
    { id: "tags", label: t("Tags"), cell: (row) => row.tags?.length ? <span className="pill-row">{row.tags.map((tag) => <Link key={tag} className="pill" href={`${base}?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</span> : dash },
    { id: "assigned", label: t("Assigned"), cell: (row) => <PeopleStack people={row.assignees} /> },
    { id: "status", label: t("Status"), sort: "status", cell: (row) => <span className="lead-state">{row.can_update === false ? <span className={statusPill(catalog, row.status)}>{statusName(catalog, row.status)}</span> : <LeadStatusForm lead={row} catalog={catalog} />}{row.junk && <span className="pill pill-lost">{t("Junk")}</span>}</span> },
    { id: "source", label: t("Source"), sort: "source", cell: (row) => sourceName(catalog, row.source) },
    { id: "last_contacted_at", label: t("Last contact"), sort: "last_contacted_at", cell: (row) => row.last_contacted_at ? <span className="nowrap" title={formatDate(row.last_contacted_at, t.locale)}>{timeAgo(row.last_contacted_at, now, t)}</span> : dash },
    { id: "created_at", label: t("Created"), sort: "created_at", cell: (row) => <span className="nowrap" title={formatDate(row.created_at, t.locale)}>{timeAgo(row.created_at, now, t)}</span> },
    { id: "place", label: t("City"), extra: true, cell: (row) => [row.city, row.state].filter(Boolean).join(", ") || dash },
    { id: "customer", label: t("Customer"), extra: true, cell: (row) => row.customer ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : dash },
    ...fields.map((field): ListColumn<Lead> => ({ id: `field_${field.id}`, label: field.name, extra: true, cell: (row) => { const value = row.field_values?.[field.id]; return value ? field.type === "date" ? formatDay(value, undefined, t.locale) : value.replaceAll("\n", ", ").slice(0, 160) : dash; } })),
  ];
  const params = leadParams(filters).toString();
  return <>
    <ListTable list="lead" label={t("Leads")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.id }}
      name={{ label: t("Name"), sort: "name", cell: (row) => <><Link href={`${base}/${row.id}`}>{row.name}</Link>{row.is_public && <> <span className="pill">{t("Public")}</span></>}
        <span className="row-links no-print"><Link href={`${base}/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.name}</span></Link>
          {row.can_update !== false && <Link href={`${base}/${row.id}?edit=1`}>{t("Edit")}<span className="visually-hidden"> {row.name}</span></Link>}
          {canConvert && !row.customer && <Link href={`/admin/customers/convert/${row.id}`}>{t("Convert")}<span className="visually-hidden"> {row.name}</span></Link>}
          {canDelete && <button type="button" className="danger-text" onClick={() => setAsking({ what: "delete", rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.name}</span></button>}</span></> }}
      rowClass={(row) => row.junk || catalog.statuses.find(({ key }) => key === row.status)?.outcome === "lost" ? "row-off" : undefined} rowTitle={(row) => row.name}
      bulk={(chosen, clear) => <><Button type="button" size="compact" onClick={() => setAsking({ what: "change", rows: chosen, clear })}><ListChecks size={15} aria-hidden="true" />{t("Change selected")}</Button>
        <Menu label={t("More")} size="compact" align="start"><a className="menu-item" href={`/lead-export?${leadQuery(filters, true)}&ids=${chosen.map(({ id }) => id).join(",")}`} download>{t("Export selected (CSV)")}</a>
          {canDelete && <button type="button" className="menu-item danger-text" onClick={() => setAsking({ what: "delete", rows: chosen, clear })}>{t("Delete selected")}</button>}</Menu></>}
      exportHref={`/lead-export?${leadQuery(filters)}`} search={search} empty={empty} />
    {asking?.what === "delete" && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete {name}?", { name: asking.rows[0].name }) : t("Move the {count} selected to Trash?", { count: asking.rows.length })}
      description={t("This lead will move to Trash. An administrator can restore it with its assignments and status.")}
      action={async (state, data) => { const result = await deleteLeads(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
    {asking?.what === "change" && <LeadBulkDialog ids={asking.rows.map(({ id }) => id)} catalog={catalog} staff={staff} tags={tags} onSaved={asking.clear} onClose={() => setAsking(null)} />}
  </>;
}
