"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Columns3, Download, RefreshCw, Trash2 } from "lucide-react";
import { AgreementStatusPill } from "./status-pill";
import { DeletePrompt } from "@/components/delete-dialog";
import { Menu } from "@/components/menu";
import { Button, buttonClass, DataTable, IconButton } from "@/components/ui";
import { deleteAgreements } from "@/lib/agreement-actions";
import { agreementBase, type Agreement, type AgreementKind, type FieldColumn } from "@/lib/agreements";
import { filterParams, pageSizes, prefsCookie, type ListFilters, type ListPrefs, type ListSort } from "@/lib/contract-list";
import type { Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Column = { id: string; label: string; sort?: ListSort; numeric?: boolean; cell: (row: Agreement) => ReactNode };
type Props = {
  kind: AgreementKind; rows: Agreement[]; fields: FieldColumn[]; meta: Page<Agreement>["meta"]; per: number; filters: ListFilters; prefs: ListPrefs;
  today: string; canManage: boolean; exportHref?: string; search: ReactNode; empty: ReactNode;
};
const keepPrefs = (kind: AgreementKind, prefs: ListPrefs) => { document.cookie = `${prefsCookie(kind)}=${encodeURIComponent(JSON.stringify(prefs))}; path=/admin; max-age=31536000; samesite=lax`; };
const dash = <span className="muted">—</span>;

export function AgreementTable({ kind, rows, fields, meta, per, filters, prefs: startPrefs, today, canManage, exportHref, search, empty }: Props) {
  const t = useT();
  const router = useRouter();
  const contract = kind === "contract";
  const base = agreementBase[kind];
  const [prefs, setPrefs] = useState(startPrefs);
  const [picked, setPicked] = useState<number[]>([]);
  const [asking, setAsking] = useState<Agreement[] | null>(null);
  const [loading, start] = useTransition();
  const day = (value: string | null) => value ? <span className="nowrap">{formatDay(value, undefined, t.locale)}</span> : dash;
  const all: Column[] = [
    { id: "customer", label: contract ? t("Customer") : t("Customer or lead"), cell: (row) => row.customer ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : row.lead ? <><Link href={`/admin/leads/${row.lead.id}`}>{row.lead.name}</Link> {t("(lead)")}</> : dash },
    ...(contract ? [{ id: "type", label: t("Contract type"), cell: (row: Agreement) => row.type?.name ?? dash }] : []),
    { id: "value", label: contract ? t("Contract value") : t("Total"), sort: "value", numeric: true, cell: (row) => usd(row.value_cents) },
    ...(contract ? [{ id: "starts_on", label: t("Start date"), sort: "starts_on" as const, cell: (row: Agreement) => day(row.starts_on) }, { id: "ends_on", label: t("End date"), sort: "ends_on" as const, cell: (row: Agreement) => day(row.ends_on) }]
      : [{ id: "valid_until", label: t("Open until"), cell: (row: Agreement) => day(row.valid_until) }]),
    { id: "project", label: t("Project"), cell: (row) => row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash },
    { id: "signature", label: t("Signature"), cell: (row) => row.status === "accepted" ? <span className="pill pill-won">{row.marked_signed_at ? t("Marked as signed") : t("Signed")}</span> : <span className="pill">{t("Not signed")}</span> },
    { id: "status", label: t("Status"), cell: (row) => <AgreementStatusPill agreement={row} /> },
    ...fields.map((field): Column => ({ id: `field_${field.id}`, label: field.name, cell: (row) => { const value = row.fields?.[field.id]; return value ? field.type === "date" ? day(value) : value.replaceAll("\n", ", ").slice(0, 160) : dash; } })),
  ];
  // The legacy columns to begin with; the company's own fields can be added.
  const shown = prefs.columns ?? all.filter(({ id }) => !id.startsWith("field_")).map(({ id }) => id);
  const columns = all.filter(({ id }) => shown.includes(id));
  const remember = (next: ListPrefs) => {
    setPrefs(next);
    keepPrefs(kind, next);
  };
  const href = (change: Partial<ListFilters>, page = 1) => `${base}?${filterParams({ ...filters, ...change }, page > 1 ? { page: String(page) } : {})}`;
  const go = (target: string) => start(() => router.push(target, { scroll: false }));
  const sortBy = (sort: ListSort) => {
    const dir = filters.sort === sort && filters.dir === "asc" ? "desc" : "asc";
    remember({ ...prefs, sort, dir });
    go(href({ sort, dir }));
  };
  const heading = (label: string, sort?: ListSort) => sort ? <button type="button" className="sort-button" onClick={() => sortBy(sort)}>{label}{filters.sort === sort && (filters.dir === "desc" ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />)}</button> : label;
  const ariaSort = (sort?: ListSort) => sort && filters.sort === sort ? filters.dir === "desc" ? "descending" : "ascending" : undefined;
  const selection = rows.filter(({ id }) => picked.includes(id));
  const every = rows.length > 0 && selection.length === rows.length;
  const late = (row: Agreement) => contract && row.ends_on !== null && row.ends_on < today && !["accepted", "void", "declined"].includes(row.status);
  const pages = [...new Set([1, meta.current_page - 1, meta.current_page, meta.current_page + 1, meta.last_page])].filter((page) => page >= 1 && page <= meta.last_page).sort((a, b) => a - b);

  return <>
    <div className="list-bar no-print">
      {canManage && rows.length > 0 && <span className="list-select"><label className="checkbox-row"><input type="checkbox" checked={every} ref={(box) => { if (box) box.indeterminate = selection.length > 0 && !every; }} onChange={() => setPicked(every ? [] : rows.map(({ id }) => id))} /> {t("Select all")}</label>
        {selection.length > 0 && <><Button type="button" variant="danger" size="compact" onClick={() => setAsking(selection)}><Trash2 size={15} aria-hidden="true" />{t("Delete selected")}</Button><span role="status">{t("{count} selected", { count: selection.length })}</span></>}</span>}
      <span className="list-tools">
        <label className="page-size"><span className="visually-hidden">{t("Rows per page")}</span><select value={per} onChange={(event) => { remember({ ...prefs, per: Number(event.target.value) }); go(`${href({})}&per=${event.target.value}`); }}>{pageSizes.map((size) => <option key={size} value={size}>{size === 500 ? t("All") : size}</option>)}</select></label>
        <Menu label={t("Export")} icon={<Download size={15} aria-hidden="true" />} size="compact" align="start">
          {exportHref && <a className="menu-item" href={exportHref} download>{t("Excel or Google Sheets (CSV)")}</a>}
          <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print or save as PDF")}</button>
        </Menu>
        <Menu label={t("Columns")} icon={<Columns3 size={15} aria-hidden="true" />} size="compact" align="start"><div className="column-list" onClick={(event) => event.stopPropagation()}>
          {all.map((column) => <label key={column.id} className="menu-check"><input type="checkbox" checked={shown.includes(column.id)} onChange={() => remember({ ...prefs, columns: shown.includes(column.id) ? shown.filter((id) => id !== column.id) : [...shown, column.id] })} /> {column.label}</label>)}</div>
          {prefs.columns && <button type="button" className="menu-item" onClick={() => remember({ ...prefs, columns: undefined })}>{t("Back to the usual columns")}</button>}</Menu>
        <IconButton type="button" aria-label={t("Reload")} title={t("Reload")} onClick={() => start(() => router.refresh())} disabled={loading}><RefreshCw size={16} aria-hidden="true" className={loading ? "spinning" : undefined} /></IconButton>
      </span>
      {search}
    </div>
    {rows.length ? <DataTable label={contract ? t("Contracts") : t("Proposals")} className="rows-on-phone contract-table"><thead><tr>
      <th scope="col" aria-sort={ariaSort("number")}>{heading("#", "number")}</th><th scope="col" aria-sort={ariaSort("title")}>{heading(t("Subject"), "title")}</th>
      {columns.map((column) => <th key={column.id} scope="col" className={column.numeric ? "numeric" : undefined} aria-sort={ariaSort(column.sort)}>{heading(column.label, column.sort)}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} className={[late(row) && "row-late", picked.includes(row.id) && "row-picked"].filter(Boolean).join(" ") || undefined}>
        <td className="row-number">{canManage && <input type="checkbox" className="no-print" checked={picked.includes(row.id)} aria-label={t("Select {title}", { title: row.title })} onChange={() => setPicked(picked.includes(row.id) ? picked.filter((id) => id !== row.id) : [...picked, row.id])} />} {row.number}</td>
        <th scope="row"><Link href={`${base}/${row.id}`}>{row.title}</Link>{row.hidden_from_customer && <> <span className="pill pill-closed">{t("Hidden")}</span></>}{late(row) && <span className="visually-hidden"> {t("(past its end date and not signed)")}</span>}
          <span className="row-links no-print"><a href={row.public_path ?? `/agreement-pdf/staff/${row.id}?view=1`} target="_blank" rel="noopener noreferrer">{t("View")}<span className="visually-hidden"> {row.title}</span></a>
            {canManage && <><Link href={`${base}/${row.id}`}>{t("Edit")}<span className="visually-hidden"> {row.title}</span></Link>{row.status !== "accepted" && <button type="button" className="danger-text" onClick={() => setAsking([row])}>{t("Delete")}<span className="visually-hidden"> {row.title}</span></button>}</>}</span></th>
        {columns.map((column) => <td key={column.id} data-label={column.label} className={column.numeric ? "numeric" : undefined}>{column.cell(row)}</td>)}
      </tr>)}</tbody></DataTable> : empty}
    {meta.total > 0 && <div className="table-footer"><span>{t("Showing {from} to {to} of {total}", { from: rows.length ? (meta.current_page - 1) * per + 1 : 0, to: rows.length ? (meta.current_page - 1) * per + rows.length : 0, total: meta.total })}</span>
      {meta.last_page > 1 && <nav className="pager no-print" aria-label={t("Pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href({}, meta.current_page - 1)}>{t("Previous")}</Link>}
        {pages.map((page, index) => <span key={page} className="page-number">{index > 0 && page - pages[index - 1] > 1 && "… "}<Link className={buttonClass({ size: "compact", variant: page === meta.current_page ? "primary" : "secondary" })} aria-current={page === meta.current_page ? "page" : undefined} href={href({}, page)}>{page}</Link></span>)}
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href({}, meta.current_page + 1)}>{t("Next")}</Link>}</nav>}</div>}
    {asking && createPortal(<DeletePrompt title={asking.length === 1 ? t("Delete “{title}”?", { title: asking[0].title }) : t("Delete the {count} selected?", { count: asking.length })} description={t("They move to Trash. An administrator can restore them. Signed ones stay.")}
      action={async (state, data) => { const result = await deleteAgreements(asking.map(({ id, revision }) => ({ id, revision: revision ?? 1 })), state, data); setPicked([]); return result; }} onClose={() => setAsking(null)} />, document.body)}
  </>;
}
