"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { StatusPills } from "./sales-view";
import { DeletePrompt } from "@/components/delete-dialog";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Button } from "@/components/ui";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { formatDay, salesBase, salesPlural, usd, type SalesDocument, type SalesKind } from "@/lib/sales";
import { deleteSalesDrafts } from "@/lib/sales-actions";
import { salesParams, type SalesFilters } from "@/lib/sales-list";
import { useT } from "@/components/i18n-provider";

type Props = { kind: SalesKind; rows: SalesDocument[]; meta: ListMeta; per: number; filters: SalesFilters; prefs: ListPrefs; canManage: boolean; search: ReactNode; empty: ReactNode };
const dash = <span className="muted">—</span>;

/** The legacy columns, with the title in front. */
export function SalesTable({ kind, rows, meta, per, filters, prefs, canManage, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ rows: SalesDocument[]; clear?: () => void } | null>(null);
  const base = salesBase[kind];
  const day = (value: string | null) => value ? <span className="nowrap">{formatDay(value, undefined, t.locale)}</span> : dash;
  const columns: ListColumn<SalesDocument>[] = [
    { id: "total", label: t("Amount"), sort: "total", numeric: true, cell: (row) => <>{usd(row.total_cents)}{row.converted_invoice && <Link className="invoiced-note" href={`/admin/sales/${row.converted_invoice.id}`}>{t("Invoiced")}<span className="visually-hidden"> {row.converted_invoice.number}</span></Link>}</> },
    { id: "tax", label: t("Total tax"), sort: "tax", numeric: true, cell: (row) => usd(row.tax_cents) },
    ...(kind === "estimate" ? [] : [{ id: "balance", label: kind === "invoice" ? t("Balance due") : t("Credit left"), sort: "balance", numeric: true, cell: (row: SalesDocument) => row.status === "published" ? usd(row.kind === "invoice" ? row.balance_cents : row.credit_left_cents ?? 0) : dash }]),
    { id: "issue_date", label: t("Date"), sort: "issue_date", cell: (row) => day(row.issue_date) },
    { id: "customer", label: t("Customer"), cell: (row) => row.customer ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : dash },
    { id: "project", label: t("Project"), cell: (row) => row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash },
    ...(kind === "credit_note" ? [] : [{ id: "due_date", label: kind === "invoice" ? t("Due date") : t("Expiry date"), sort: "due_date", cell: (row: SalesDocument) => day(row.due_date) }]),
    { id: "reference", label: t("Reference #"), sort: "reference", extra: kind === "invoice", cell: (row) => row.reference ?? dash },
    { id: "agent", label: t("Sale agent"), extra: true, cell: (row) => row.sale_agent?.name ?? dash },
    { id: "status", label: t("Status"), cell: (row) => <StatusPills document={row} /> },
  ];
  const editable = (row: SalesDocument) => row.status !== "void" && row.answer !== "accepted" && !(row.converted_invoice && row.status === "published");
  return <>
    <ListTable list={kind} label={t(salesPlural[kind])} base={base} params={salesParams(filters).toString()} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => <span className="nowrap">{row.number}</span> }}
      name={{ label: t("Title"), sort: "title", cell: (row) => <><Link href={`/admin/sales/${row.id}`}>{row.title}</Link>
        <span className="row-links no-print"><Link href={`/admin/sales/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.number}</span></Link>
          {canManage && editable(row) && <Link href={`/admin/sales/${row.id}/edit`}>{t("Edit")}<span className="visually-hidden"> {row.number}</span></Link>}
          {canManage && row.status === "draft" && <button type="button" className="danger-text" onClick={() => setAsking({ rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.number}</span></button>}</span></> }}
      rowClass={(row) => row.payment_status === "overdue" ? "row-late" : undefined} rowTitle={(row) => row.number}
      bulk={canManage ? (chosen, clear) => <Button type="button" variant="danger" size="compact" onClick={() => setAsking({ rows: chosen, clear })}><Trash2 size={15} aria-hidden="true" />{t("Delete selected")}</Button> : undefined}
      exportHref={`/sales-export/${base.split("/").pop()}?${salesParams(filters)}`} search={search} empty={empty} />
    {asking && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete “{title}”?", { title: asking.rows[0].number }) : t("Delete the {count} selected?", { count: asking.rows.length })} description={t("Drafts move to Trash, where an administrator can restore them. Documents that were already sent stay: void them instead.")}
      action={async (state, data) => { const result = await deleteSalesDrafts(asking.rows.map(({ id, revision }) => ({ id, revision })), state, data); asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
  </>;
}
