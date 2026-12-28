"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { saveBudget } from "@/lib/accounting-extras-actions";
import { accountLabel, money, monthShort, type Budget, type BudgetRow } from "@/lib/accounting";
import { parseCents } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

const amount = (cents: number) => cents ? (cents / 100).toFixed(2) : "";

/** Twelve monthly amounts per income and expense account, with a quick way to spread a yearly figure. */
export function BudgetEditor({ budget }: { budget: Budget }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveBudget.bind(null, budget.id), {});
  const [values, setValues] = useState<Record<number, string[]>>(() => Object.fromEntries(budget.rows.map((row) => [row.id, row.amounts.map(amount)])));
  const set = (account: number, month: number, value: string) => setValues({ ...values, [account]: values[account].map((old, index) => index === month ? value : old) });
  const spread = (account: number) => {
    const total = values[account].reduce((sum, value) => sum + (parseCents(value) ?? 0), 0);
    const share = Math.floor(total / 12);
    setValues({ ...values, [account]: Array.from({ length: 12 }, (_, index) => amount(index === 11 ? total - share * 11 : share)) });
  };
  const rowTotal = (row: BudgetRow) => values[row.id].reduce((sum, value) => sum + (parseCents(value) ?? 0), 0);
  const section = (group: "income" | "expense", title: string) => {
    const rows = budget.rows.filter((row) => row.group === group);
    if (!rows.length) return null;
    return <section aria-labelledby={`budget-${group}`}><h2 id={`budget-${group}`}>{title}</h2>
      <Panel><div className="table-scroll budget-grid"><table aria-label={t("{title} budget by month", { title })}>
        <thead><tr><th scope="col">{t("Account")}</th>{budget.months.map((month) => <th key={month} scope="col" className="numeric">{monthShort(month, t.locale)}</th>)}<th scope="col" className="numeric">{t("Year")}</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <th scope="row">{accountLabel(row)}<input type="hidden" name="account_ids" value={row.id} />
            <div><button type="button" className="link-button" onClick={() => spread(row.id)}>{t("Spread evenly")}</button></div></th>
          {budget.months.map((month, index) => <td key={month}><input name={`amount[${row.id}][${index}]`} inputMode="decimal" maxLength={13} value={values[row.id][index]}
            onChange={(event) => set(row.id, index, event.target.value)} aria-label={`${row.name}, ${monthShort(month, t.locale)}`} placeholder="0" /></td>)}
          <td className="numeric"><strong>{money(rowTotal(row))}</strong></td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">{t("Total")}</th>{budget.months.map((month, index) => <td key={month} className="numeric">{money(rows.reduce((sum, row) => sum + (parseCents(values[row.id][index]) ?? 0), 0))}</td>)}
          <td className="numeric"><strong>{money(rows.reduce((sum, row) => sum + rowTotal(row), 0))}</strong></td></tr></tfoot>
      </table></div></Panel></section>;
  };
  return <form action={action} className="form-stack budget-editor">
    <Panel className="lead-form"><label className="field">{t("Name")}<input name="name" required maxLength={120} defaultValue={budget.name} /></label>
      <p className="muted">{t("Type a yearly figure in any month and use “Spread evenly” to share it across the twelve months.")}</p></Panel>
    {section("income", "Income")}
    {section("expense", "Expenses")}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      <Link href={`/admin/accounting/budgets/${budget.id}`} className={buttonClass()}>{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save budget")}</Button>
    </div>
  </form>;
}
