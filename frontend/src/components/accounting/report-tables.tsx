import Link from "@/platform/link";
import { DataTable } from "@/components/ui";
import { money, type ReportLink, type ReportTable, type ReportTableRow, type TableReport } from "@/lib/accounting";
import { intlLocale, type T } from "@/lib/i18n";
import { formatDay } from "@/lib/sales";
import { useT } from "#use-t";

const pages: Record<Exclude<ReportLink["kind"], "account">, string> = { entry: "/admin/accounting/journal", customer: "/admin/customers", vendor: "/admin/vendors", sales: "/admin/sales" };
/** Words this app puts in a column of names. */
const own = ["Total", "No vendor", "Net income"];
const isMonth = (label: string) => /^\d{4}-\d{2}$/.test(label);
const heading = (label: string, t: T) => isMonth(label) ? new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${label}-01T12:00:00Z`)) : t(label);

function show(value: ReportTableRow[string], type: ReportTable["columns"][number]["type"], t: T) {
  if (value === null || value === undefined || value === "" || typeof value === "object") return null;
  if (type === "money") return money(Number(value));
  if (type === "day") return <span className="nowrap">{formatDay(String(value), undefined, t.locale)}</span>;
  return type === "word" || own.includes(String(value)) ? t(String(value)) : String(value);
}

/** Every table of a report. The first column names the row and links to its record. */
export function ReportTables({ report, accountHref }: { report: TableReport; accountHref: (id: number) => string }) {
  const t = useT();
  const href = ({ kind, id }: ReportLink) => id === null ? null : kind === "account" ? accountHref(id) : `${pages[kind]}/${id}`;
  return <>
    {report.truncated && <p className="notice" role="status">{t("This period has more lines than fit on one page. Choose one account or a shorter range to see them all.")}</p>}
    {report.tables.map((table) => {
      const title = table.own ? table.title : t(table.title), numeric = (type: string) => type === "money" || type === "count" ? "numeric" : undefined;
      return <section key={table.title} className="ledger-account"><h2>{title}</h2>
        {table.rows.length || table.total ? <DataTable label={title} className="report-table"><thead><tr>{table.columns.map((column) => <th key={column.key} className={numeric(column.type)}>{heading(column.label, t)}</th>)}</tr></thead>
          <tbody>{table.rows.map((row, index) => <tr key={index}>{table.columns.map((column, at) => {
            const text = show(row[column.key], column.type, t), link = at === 0 && row.link ? href(row.link) : null;
            return at === 0 ? <th key={column.key} scope="row">{link && text ? <Link href={link}>{text}</Link> : text}</th> : <td key={column.key} className={numeric(column.type)}>{text}</td>;
          })}</tr>)}</tbody>
          {table.total && <tfoot><tr className="report-total">{table.columns.map((column, at) => at === 0 ? <th key={column.key} scope="row">{show(table.total![column.key], "word", t)}</th> : <td key={column.key} className={numeric(column.type)}>{show(table.total![column.key], column.type, t)}</td>)}</tr></tfoot>}
        </DataTable> : <p className="muted report-note">{t("Nothing in this period")}</p>}</section>;
    })}
  </>;
}
