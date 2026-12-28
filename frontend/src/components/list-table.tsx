"use client";

import Link from "@/platform/link";
import { useRouter } from "@/platform/router";
import { useState, useTransition, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Columns3, Download, RefreshCw } from "lucide-react";
import { Menu } from "@/components/menu";
import { buttonClass, DataTable, IconButton } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { pageSizes, prefsCookie, type ListMeta, type ListPrefs } from "@/lib/list-view";

export type ListColumn<Row> = { id: string; label: string; sort?: string; numeric?: boolean; /** Off until somebody adds it. */ extra?: boolean; cell: (row: Row) => ReactNode };
type Props<Row> = {
  /** Which list this is, for what the browser remembers. */
  list: string; label: string; base: string;
  /** The filters that are on, as they stand in the address. */
  params: string; sort?: string; dir?: "asc" | "desc"; prefs: ListPrefs; per: number; meta: ListMeta;
  rows: Row[]; lead: { label: string; sort?: string; cell: (row: Row) => ReactNode }; name: { label: string; sort?: string; cell: (row: Row) => ReactNode }; columns: ListColumn<Row>[];
  rowClass?: (row: Row) => string | undefined;
  /** With both, rows get a checkbox and the chosen ones these buttons. */
  rowTitle?: (row: Row) => string; bulk?: (chosen: Row[], clear: () => void) => ReactNode;
  exportHref?: string; exports?: ReactNode; search: ReactNode; empty: ReactNode;
};

const keepPrefs = (list: string, prefs: ListPrefs) => { document.cookie = `${prefsCookie(list)}=${encodeURIComponent(JSON.stringify(prefs))}; path=/admin; max-age=31536000; samesite=lax`; };

/** A full list as on the legacy pages: choose rows, page size, export, columns, sorting and pages. */
export function ListTable<Row extends { id: number }>({ list, label, base, params, sort, dir = "asc", prefs: startPrefs, per, meta, rows, lead, name, columns: all, rowClass, rowTitle, bulk, exportHref, exports, search, empty }: Props<Row>) {
  const t = useT();
  const router = useRouter();
  const [prefs, setPrefs] = useState(startPrefs);
  const [picked, setPicked] = useState<number[]>([]);
  const [loading, start] = useTransition();
  const shown = prefs.columns ?? all.filter(({ extra }) => !extra).map(({ id }) => id);
  const columns = all.filter(({ id }) => shown.includes(id));
  const remember = (next: ListPrefs) => {
    setPrefs(next);
    keepPrefs(list, next);
  };
  const href = (change: Record<string, string>) => {
    const query = new URLSearchParams(params);
    Object.entries(change).forEach(([key, value]) => query.set(key, value));
    return query.size ? `${base}?${query}` : base;
  };
  const pageHref = (page: number) => href(page > 1 ? { page: String(page) } : {});
  const go = (target: string) => start(() => router.push(target, { scroll: false }));
  const sortBy = (column: string) => {
    const next = sort === column && dir === "asc" ? "desc" as const : "asc" as const;
    remember({ ...prefs, sort: column, dir: next });
    go(href({ sort: column, dir: next }));
  };
  const heading = (text: string, column?: string) => column ? <button type="button" className="sort-button" onClick={() => sortBy(column)}>{text}{sort === column && (dir === "desc" ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />)}</button> : text;
  const ariaSort = (column?: string) => column && sort === column ? dir === "desc" ? "descending" : "ascending" : undefined;
  const selection = rows.filter(({ id }) => picked.includes(id));
  const every = rows.length > 0 && selection.length === rows.length;
  const pages = [...new Set([1, meta.current_page - 1, meta.current_page, meta.current_page + 1, meta.last_page])].filter((page) => page >= 1 && page <= meta.last_page).sort((a, b) => a - b);
  const first = rows.length ? (meta.current_page - 1) * per + 1 : 0;

  return <>
    <div className="list-bar no-print" data-rows={meta.total} data-pages={meta.last_page} aria-busy={loading}>
      {bulk && rows.length > 0 && <span className="list-select"><label className="checkbox-row"><input type="checkbox" checked={every} ref={(box) => { if (box) box.indeterminate = selection.length > 0 && !every; }} onChange={() => setPicked(every ? [] : rows.map(({ id }) => id))} /> {t("Select all")}</label>
        {selection.length > 0 && <>{bulk(selection, () => setPicked([]))}<span role="status">{t("{count} selected", { count: selection.length })}</span></>}</span>}
      <span className="list-tools">
        <label className="page-size"><span className="visually-hidden">{t("Rows per page")}</span><select value={per} onChange={(event) => { remember({ ...prefs, per: Number(event.target.value) }); go(href({ per: event.target.value })); }}>{pageSizes.map((size) => <option key={size} value={size}>{size === 500 ? t("All") : size}</option>)}</select></label>
        <Menu label={t("Export")} icon={<Download size={15} aria-hidden="true" />} size="compact" align="start">
          {exportHref && <a className="menu-item" href={exportHref} download>{t("Excel or Google Sheets (CSV)")}</a>}
          {exports}
          <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print or save as PDF")}</button>
        </Menu>
        <Menu label={t("Columns")} icon={<Columns3 size={15} aria-hidden="true" />} size="compact" align="start"><div className="column-list" onClick={(event) => event.stopPropagation()}>
          {all.map((column) => <label key={column.id} className="menu-check"><input type="checkbox" checked={shown.includes(column.id)} onChange={() => remember({ ...prefs, columns: shown.includes(column.id) ? shown.filter((id) => id !== column.id) : [...shown, column.id] })} /> {column.label}</label>)}</div>
          {prefs.columns && <button type="button" className="menu-item" onClick={() => remember({ ...prefs, columns: undefined })}>{t("Back to the usual columns")}</button>}</Menu>
        <IconButton type="button" aria-label={t("Reload")} title={t("Reload")} onClick={() => start(() => router.refresh())} disabled={loading}><RefreshCw size={16} aria-hidden="true" className={loading ? "spinning" : undefined} /></IconButton>
      </span>
      {search}
    </div>
    {rows.length ? <DataTable label={label} className="rows-on-phone contract-table"><thead><tr>
      <th scope="col" aria-sort={ariaSort(lead.sort)}>{heading(lead.label, lead.sort)}</th><th scope="col" aria-sort={ariaSort(name.sort)}>{heading(name.label, name.sort)}</th>
      {columns.map((column) => <th key={column.id} scope="col" className={column.numeric ? "numeric" : undefined} aria-sort={ariaSort(column.sort)}>{heading(column.label, column.sort)}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} className={[rowClass?.(row), picked.includes(row.id) && "row-picked"].filter(Boolean).join(" ") || undefined}>
        <td className="row-number">{bulk && <input type="checkbox" className="no-print" checked={picked.includes(row.id)} aria-label={t("Select {title}", { title: rowTitle?.(row) ?? String(row.id) })} onChange={() => setPicked(picked.includes(row.id) ? picked.filter((id) => id !== row.id) : [...picked, row.id])} />} {lead.cell(row)}</td>
        <th scope="row">{name.cell(row)}</th>
        {columns.map((column) => <td key={column.id} data-label={column.label} className={column.numeric ? "numeric" : undefined}>{column.cell(row)}</td>)}
      </tr>)}</tbody></DataTable> : empty}
    {meta.total > 0 && <div className="table-footer"><span>{t("Showing {from} to {to} of {total}", { from: first, to: rows.length ? first + rows.length - 1 : 0, total: meta.total })}</span>
      {meta.last_page > 1 && <nav className="pager no-print" aria-label={t("Pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        {pages.map((page, index) => <span key={page} className="page-number">{index > 0 && page - pages[index - 1] > 1 && "… "}<Link className={buttonClass({ size: "compact", variant: page === meta.current_page ? "primary" : "secondary" })} aria-current={page === meta.current_page ? "page" : undefined} href={pageHref(page)}>{page}</Link></span>)}
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}</nav>}</div>}
  </>;
}
