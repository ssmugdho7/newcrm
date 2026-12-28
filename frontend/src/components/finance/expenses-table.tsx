"use client";

import Link from "@/platform/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListChecks, Paperclip, Repeat } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { ManagedField } from "@/components/lists/managed-field";
import { Menu } from "@/components/menu";
import { FormDialog } from "@/components/projects/form-dialog";
import { Button } from "@/components/ui";
import { changeExpenses, deleteExpenses } from "@/lib/expense-actions";
import { expenseParams, expenseQuery, type ExpenseFilters } from "@/lib/expense-list";
import { expenseMethods, type Expense, type ExpenseCategory, type PaidWith } from "@/lib/finance";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { listChoices } from "@/lib/managed-lists";
import { formatDay, usd } from "@/lib/sales";

type Props = { rows: Expense[]; categories: ExpenseCategory[]; accounts: PaidWith[]; meta: ListMeta; per: number; filters: ExpenseFilters; prefs: ListPrefs; editable: boolean; search: ReactNode; empty: ReactNode };
const base = "/admin/expenses";
const dash = <span className="muted">—</span>;

/** The legacy columns, in the legacy order. */
export function ExpensesTable({ rows, categories, accounts, meta, per, filters, prefs, editable, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ what: "delete" | "change"; rows: Expense[]; clear?: () => void } | null>(null);
  const columns: ListColumn<Expense>[] = [
    { id: "amount", label: t("Amount"), sort: "amount", numeric: true, cell: (row) => <strong>{usd(row.amount_cents)}</strong> },
    { id: "name", label: t("Name"), sort: "name", cell: (row) => <span className="cell-wide">{row.title}{row.vendor && <small className="muted payment-title">{row.vendor}</small>}</span> },
    { id: "receipt", label: t("Receipt"), cell: (row) => row.receipts.length ? <span className="receipt-links">{row.receipts.slice(0, 2).map((file) => <a key={file.id} href={`/record-file/expense/${row.id}/${file.id}`} title={file.name}><Paperclip size={13} aria-hidden="true" /><span>{file.name}</span></a>)}{row.receipts.length > 2 && <small className="muted">+{row.receipts.length - 2}</small>}</span> : dash },
    { id: "date", label: t("Date"), sort: "date", cell: (row) => <span className="nowrap">{formatDay(row.spent_on, undefined, t.locale)}</span> },
    { id: "project", label: t("Project"), sort: "project", cell: (row) => row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash },
    { id: "customer", label: t("Customer"), sort: "customer", cell: (row) => row.customer ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : dash },
    { id: "invoice", label: t("Invoice"), cell: (row) => row.invoice ? <Link href={`/admin/sales/${row.invoice.id}`}>{row.invoice.number}</Link> : dash },
    { id: "reference", label: t("Reference #"), sort: "reference", cell: (row) => row.reference ?? dash },
    { id: "method", label: t("Payment method"), sort: "method", cell: (row) => row.payment_method ? t(expenseMethods[row.payment_method]) : dash },
    { id: "paid_with", label: t("Paid with"), extra: true, cell: (row) => row.paid_from?.name ?? dash },
    { id: "tax", label: t("Tax"), extra: true, numeric: true, cell: (row) => row.tax_cents ? usd(row.tax_cents) : dash },
    { id: "notes", label: t("Notes"), extra: true, cell: (row) => row.notes?.slice(0, 160) ?? dash },
    { id: "recorded_by", label: t("Recorded by"), extra: true, cell: (row) => row.recorded_by ?? dash },
  ];
  const params = expenseParams(filters).toString(), same = <option value="">{t("Leave as it is")}</option>;
  return <>
    <ListTable list="expense" label={t("Expenses")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.id }}
      name={{ label: t("Category"), sort: "category", cell: (row) => <><Link href={`${base}/${row.id}`}>{t(row.category_name)}<span className="visually-hidden">: {row.title}</span></Link>
        <ExpenseMarks expense={row} />
        <span className="row-links no-print"><Link href={`${base}/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.title}</span></Link>
          {editable && <><Link href={`${base}/${row.id}/edit`}>{t("Edit")}<span className="visually-hidden"> {row.title}</span></Link><Link href={`${base}/new?copy=${row.id}`}>{t("Copy")}<span className="visually-hidden"> {row.title}</span></Link>
            <button type="button" className="danger-text" onClick={() => setAsking({ what: "delete", rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.title}</span></button></>}</span></> }}
      rowTitle={(row) => row.title}
      bulk={editable ? (chosen, clear) => <><Button type="button" size="compact" onClick={() => setAsking({ what: "change", rows: chosen, clear })}><ListChecks size={15} aria-hidden="true" />{t("Change selected")}</Button>
        <Menu label={t("More")} size="compact" align="start"><a className="menu-item" href={`/expense-export?${expenseQuery(filters)}&ids=${chosen.map(({ id }) => id).join(",")}`} download>{t("Export selected (CSV)")}</a>
          <button type="button" className="menu-item danger-text" onClick={() => setAsking({ what: "delete", rows: chosen, clear })}>{t("Delete selected")}</button></Menu></> : undefined}
      exportHref={`/expense-export?${expenseQuery(filters)}`} search={search} empty={empty} />
    {asking?.what === "delete" && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete {name}?", { name: asking.rows[0].title }) : t("Move the {count} selected to Trash?", { count: asking.rows.length })}
      description={t("It moves to Trash and drops out of reports. An administrator can restore it.")}
      action={async (state, data) => { const result = await deleteExpenses(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
    {asking?.what === "change" && createPortal(<FormDialog title={asking.rows.length === 1 ? t("Change 1 expense") : t("Change {count} expenses", { count: asking.rows.length })} submit={t("Save changes")} onClose={() => setAsking(null)}
      action={async (state, data) => { const result = await changeExpenses(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }}>
      <div className="form-grid">
        <ManagedField list="expense-categories" label={t("Category")} name="category" first={same} options={listChoices(categories, t)} />
        <label className="field">{t("Payment method")}<select name="payment_method">{same}{Object.entries(expenseMethods).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
        {accounts.length > 0 && <label className="field">{t("Paid with")}<select name="paid_with">{same}{accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label className="field">{t("Billable")}<select name="billable">{same}<option value="yes">{t("Yes")}</option><option value="no">{t("No")}</option></select></label>
      </div>
    </FormDialog>, document.body)}
  </>;
}

/** Whether the customer pays for it, was charged for it, and whether it repeats. */
export function ExpenseMarks({ expense }: { expense: Expense }) {
  const t = useT();
  return <span className="pill-row expense-marks">{expense.invoice ? <span className="pill pill-won">{t("Billed")}</span> : expense.billable && <span className="pill pill-lost">{t("Not invoiced")}</span>}
    {expense.repeat && <span className="pill"><Repeat size={12} aria-hidden="true" /> {t("Repeating")}</span>}</span>;
}
