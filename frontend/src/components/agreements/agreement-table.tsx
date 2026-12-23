"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { AgreementStatusPill } from "./status-pill";
import { DeletePrompt } from "@/components/delete-dialog";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Button } from "@/components/ui";
import { deleteAgreements } from "@/lib/agreement-actions";
import { agreementBase, type Agreement, type AgreementKind, type FieldColumn } from "@/lib/agreements";
import { filterParams, type ListFilters } from "@/lib/contract-list";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { formatDay, usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Props = {
  kind: AgreementKind; rows: Agreement[]; fields: FieldColumn[]; meta: ListMeta; per: number; filters: ListFilters; prefs: ListPrefs;
  today: string; canManage: boolean; exportHref?: string; search: ReactNode; empty: ReactNode;
};
const dash = <span className="muted">—</span>;

export function AgreementTable({ kind, rows, fields, meta, per, filters, prefs, today, canManage, exportHref, search, empty }: Props) {
  const t = useT();
  const contract = kind === "contract";
  const base = agreementBase[kind];
  const [asking, setAsking] = useState<{ rows: Agreement[]; clear?: () => void } | null>(null);
  const day = (value: string | null) => value ? <span className="nowrap">{formatDay(value, undefined, t.locale)}</span> : dash;
  const columns: ListColumn<Agreement>[] = [
    { id: "customer", label: contract ? t("Customer") : t("Customer or lead"), cell: (row) => row.customer ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : row.lead ? <><Link href={`/admin/leads/${row.lead.id}`}>{row.lead.name}</Link> {t("(lead)")}</> : dash },
    ...(contract ? [{ id: "type", label: t("Contract type"), cell: (row: Agreement) => row.type?.name ?? dash }] : []),
    { id: "value", label: contract ? t("Contract value") : t("Total"), sort: "value", numeric: true, cell: (row) => usd(row.value_cents) },
    ...(contract ? [{ id: "starts_on", label: t("Start date"), sort: "starts_on", cell: (row: Agreement) => day(row.starts_on) }, { id: "ends_on", label: t("End date"), sort: "ends_on", cell: (row: Agreement) => day(row.ends_on) }]
      : [{ id: "valid_until", label: t("Open until"), cell: (row: Agreement) => day(row.valid_until) }]),
    { id: "project", label: t("Project"), cell: (row) => row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash },
    { id: "signature", label: t("Signature"), cell: (row) => row.status === "accepted" ? <span className="pill pill-won">{row.marked_signed_at ? t("Marked as signed") : t("Signed")}</span> : <span className="pill">{t("Not signed")}</span> },
    { id: "status", label: t("Status"), cell: (row) => <AgreementStatusPill agreement={row} /> },
    ...(contract ? [{ id: "assignees", label: t("Assigned to"), extra: true, cell: (row: Agreement) => row.assignees?.length ? row.assignees.map(({ name }) => name).join(", ") : dash }] : []),
    // The company's own fields can be added to the legacy columns.
    ...fields.map((field): ListColumn<Agreement> => ({ id: `field_${field.id}`, label: field.name, extra: true, cell: (row) => { const value = row.fields?.[field.id]; return value ? field.type === "date" ? day(value) : value.replaceAll("\n", ", ").slice(0, 160) : dash; } })),
  ];
  const late = (row: Agreement) => contract && row.ends_on !== null && row.ends_on < today && !["accepted", "void", "declined"].includes(row.status);

  return <>
    <ListTable list={kind} label={contract ? t("Contracts") : t("Proposals")} base={base} params={filterParams(filters).toString()} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.number }}
      name={{ label: t("Subject"), sort: "title", cell: (row) => <><Link href={`${base}/${row.id}`}>{row.title}</Link>{row.hidden_from_customer && <> <span className="pill pill-closed">{t("Hidden")}</span></>}{late(row) && <span className="visually-hidden"> {t("(past its end date and not signed)")}</span>}
        <span className="row-links no-print"><a href={row.public_path ?? `${base}/${row.id}/preview`} target="_blank" rel="noopener noreferrer">{t("View")}<span className="visually-hidden"> {row.title}</span></a>
          {canManage && <><Link href={`${base}/${row.id}`}>{t("Edit")}<span className="visually-hidden"> {row.title}</span></Link>{row.status !== "accepted" && <button type="button" className="danger-text" onClick={() => setAsking({ rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.title}</span></button>}</>}</span></> }}
      rowClass={(row) => late(row) ? "row-late" : undefined} rowTitle={(row) => row.title}
      bulk={canManage ? (chosen, clear) => <Button type="button" variant="danger" size="compact" onClick={() => setAsking({ rows: chosen, clear })}><Trash2 size={15} aria-hidden="true" />{t("Delete selected")}</Button> : undefined}
      exportHref={exportHref} search={search} empty={empty} />
    {asking && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete “{title}”?", { title: asking.rows[0].title }) : t("Delete the {count} selected?", { count: asking.rows.length })} description={t("They move to Trash. An administrator can restore them. Signed ones stay.")}
      action={async (state, data) => { const result = await deleteAgreements(asking.rows.map(({ id, revision }) => ({ id, revision: revision ?? 1 })), state, data); asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
  </>;
}
