"use client";

import Link from "@/platform/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { AgreementStatusPill } from "@/components/agreements/status-pill";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Button } from "@/components/ui";
import { deleteAgreements } from "@/lib/agreement-actions";
import type { Agreement, FieldColumn } from "@/lib/agreements";
import { formatDate } from "@/lib/crm";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { proposalParams, proposalQuery, type ProposalFilters } from "@/lib/proposal-list";
import { formatDay, usd } from "@/lib/sales";

type Props = { rows: Agreement[]; fields: FieldColumn[]; meta: ListMeta; per: number; filters: ProposalFilters; prefs: ListPrefs; canManage: boolean; search: ReactNode; empty: ReactNode };
const base = "/admin/proposals";
const dash = <span className="muted">—</span>;

/** The legacy columns, in the legacy order. */
export function ProposalsTable({ rows, fields, meta, per, filters, prefs, canManage, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ rows: Agreement[]; clear?: () => void } | null>(null);
  const day = (value?: string | null) => value ? <span className="nowrap">{formatDay(value, undefined, t.locale)}</span> : dash;
  const columns: ListColumn<Agreement>[] = [
    { id: "to", label: t("To"), cell: (row) => <ProposalParty proposal={row} /> },
    { id: "total", label: t("Total"), sort: "value", numeric: true, cell: (row) => usd(row.value_cents) },
    { id: "date", label: t("Date"), sort: "proposal_date", cell: (row) => day(row.proposal_date) },
    { id: "valid_until", label: t("Open until"), sort: "valid_until", cell: (row) => day(row.valid_until) },
    { id: "project", label: t("Project"), cell: (row) => row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash },
    { id: "tags", label: t("Tags"), cell: (row) => row.tags?.length ? <span className="pill-row">{row.tags.map((tag) => <Link key={tag} className="pill" href={`${base}?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</span> : dash },
    { id: "created_at", label: t("Date created"), sort: "created_at", cell: (row) => row.created_at ? <span className="nowrap">{formatDate(row.created_at, t.locale)}</span> : dash },
    { id: "assigned", label: t("Assigned to"), extra: true, cell: (row) => row.assigned_to?.name ?? dash },
    { id: "status", label: t("Status"), cell: (row) => <AgreementStatusPill agreement={row} /> },
    // The company's own fields can be added to the legacy columns.
    ...fields.map((field): ListColumn<Agreement> => ({ id: `field_${field.id}`, label: field.name, extra: true, cell: (row) => { const value = row.fields?.[field.id]; return value ? field.type === "date" ? day(value) : value.replaceAll("\n", ", ").slice(0, 160) : dash; } })),
  ];
  return <>
    <ListTable list="proposal" label={t("Proposals")} base={base} params={proposalParams(filters).toString()} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => <span className="nowrap">{row.number}</span> }}
      name={{ label: t("Subject"), sort: "title", cell: (row) => <><Link href={`${base}/${row.id}`}>{row.title}</Link>{row.hidden_from_customer && <> <span className="pill pill-closed">{t("Hidden")}</span></>}
        <span className="row-links no-print"><a href={row.public_path ?? `/agreement-pdf/staff/${row.id}?view=1`} target="_blank" rel="noopener noreferrer">{t("View")}<span className="visually-hidden"> {row.title}</span></a>
          {canManage && <><Link href={`${base}/${row.id}`}>{t("Edit")}<span className="visually-hidden"> {row.title}</span></Link>{row.status !== "accepted" && <button type="button" className="danger-text" onClick={() => setAsking({ rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.title}</span></button>}</>}</span></> }}
      rowClass={(row) => row.expired ? "row-late" : undefined} rowTitle={(row) => row.title}
      bulk={canManage ? (chosen, clear) => <Button type="button" variant="danger" size="compact" onClick={() => setAsking({ rows: chosen, clear })}><Trash2 size={15} aria-hidden="true" />{t("Delete selected")}</Button> : undefined}
      exportHref={`/proposal-export?${proposalQuery(filters)}`} search={search} empty={empty} />
    {asking && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete “{title}”?", { title: asking.rows[0].title }) : t("Delete the {count} selected?", { count: asking.rows.length })} description={t("They move to Trash. An administrator can restore them. Signed ones stay.")}
      action={async (state, data) => { const result = await deleteAgreements(asking.rows.map(({ id, revision }) => ({ id, revision: revision ?? 1 })), state, data); asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
  </>;
}

/** Who it is written to, linked to the customer or lead it belongs to. */
export function ProposalParty({ proposal }: { proposal: Agreement }) {
  const t = useT();
  const { customer, lead, to_name } = proposal;
  if (customer) return <Link href={`/admin/customers/${customer.id}`}>{to_name || customer.name}</Link>;
  return lead ? <><Link href={`/admin/leads/${lead.id}`}>{to_name || lead.name}</Link> {t("(lead)")}</> : to_name || dash;
}
