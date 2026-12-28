"use client";
import Link from "@/platform/link";
import { useActionState } from "react";
import { CheckCheck } from "lucide-react";
import { Button, buttonClass } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { AccountOptions } from "@/components/accounting/account-options";
import { addToAccount, confirmMatches, undoSort } from "@/lib/bank-actions";
import type { BankTransaction } from "@/lib/bank";
import { accountLabel, money, sourceLabels, type AccountChoice } from "@/lib/accounting";
import { formatDay } from "@/lib/sales";

function Amount({ cents }: { cents: number }) {
  const t = useT();
  return <span className={`bank-amount${cents > 0 ? " in" : ""}`}><span className="visually-hidden">{cents > 0 ? t("Money in") : t("Money out")} </span>{cents > 0 ? "+" : ""}{money(cents)}</span>;
}

/** Confirms every sure match on the page in one go. */
export function ConfirmAll({ rows }: { rows: BankTransaction[] }) {
  const t = useT();
  const items = rows.flatMap((row) => row.match ? [{ id: row.id, entry_id: row.match.entry_id, account_id: row.match.account_id }] : []);
  const [state, action, pending] = useActionState(confirmMatches.bind(null, items), {});
  if (items.length < 2 && !state.message) return null;
  return <form action={action} className="bank-confirm-all">
    {items.length > 1 && <Button disabled={pending}><CheckCheck size={16} aria-hidden="true" />{pending ? t("Matching…") : t("Confirm all {count} matches", { count: items.length })}</Button>}
    {state.message && <p className={`notice ${state.saved ? "success" : "warning"}`} role="status">{t(state.message)}</p>}
  </form>;
}

/** A transaction waiting to be sorted: confirm the match, or pick an account. */
export function ReviewRow({ row, accounts, manage }: { row: BankTransaction; accounts: AccountChoice[]; manage: boolean }) {
  const t = useT();
  const match = row.match;
  const [confirmed, confirm, confirming] = useActionState(confirmMatches.bind(null, match ? [{ id: row.id, entry_id: match.entry_id, account_id: match.account_id }] : []), {});
  const [added, add, adding] = useActionState(addToAccount.bind(null, row.id, row.amount_cents), {});
  const message = confirmed.message && !confirmed.saved ? confirmed.message : added.message;
  return <li className="bank-row">
    <div className="bank-what"><strong>{row.description}</strong>
      <small>{formatDay(row.date, undefined, t.locale)}{row.check_number ? ` · ${t("Check {number}", { number: row.check_number })}` : ""}{row.category ? ` · ${row.category}` : ""}</small>
      {row.note && <small className="bank-note">{row.note}</small>}</div>
    <Amount cents={row.amount_cents} />
    <div className="bank-sort">
      {match ? <div className="bank-match"><span className="pill pill-won">{t("Match")}</span>
        <span>{match.memo ?? t(sourceLabels[match.source_type])}<small>{t(sourceLabels[match.source_type])} · {formatDay(match.date, undefined, t.locale)}{match.customer ? ` · ${match.customer}` : ""}</small></span>
        {manage && <form action={confirm}><Button variant="primary" size="compact" disabled={confirming} aria-label={t("Confirm the match for {description}", { description: row.description })}>{confirming ? t("Matching…") : t("Confirm")}</Button></form>}</div>
        : manage && <form action={add} className="bank-add">
          {/* Keyed: a suggestion that arrives when the list refreshes replaces the untouched choice. */}
          <select key={row.suggested_account_id ?? 0} name="account_id" required defaultValue={row.suggested_account_id ?? ""} aria-label={t("Account for {description}", { description: row.description })}>
            <option value="">{(row.possible ?? 0) > 1 ? t("{count} possible matches, or choose an account", { count: row.possible ?? 0 }) : t("Choose an account")}</option><AccountOptions accounts={accounts} moneyIn={row.amount_cents > 0} /></select>
          <Button size="compact" variant={row.suggested_account_id ? "primary" : "secondary"} disabled={adding} aria-label={t("Add {description}", { description: row.description })}>{adding ? t("Adding…") : t("Add")}</Button></form>}
      <Link href={`/admin/accounting/bank/${row.id}`} className={buttonClass({ variant: "ghost", size: "compact" })} aria-label={manage ? t("More for {description}", { description: row.description }) : t("Open {description}", { description: row.description })}>{manage ? t("More") : t("Open")}</Link>
    </div>
    {message && <p className="notice error" role="alert">{t(message)}</p>}
  </li>;
}

/** What a sorted transaction became in the books. */
export function Outcome({ row }: { row: BankTransaction }) {
  const t = useT();
  if (row.status === "excluded") return <span>{t("Left out of the books")}</span>;
  if (row.matched.length) return <span>{t("Matched to")} {row.matched.map((item, index) => <span key={index}>{index > 0 && ", "}
    {item.entry_id ? <Link href={`/admin/accounting/journal/${item.entry_id}`}>{item.memo ?? t(sourceLabels[item.source_type])}</Link> : t(sourceLabels[item.source_type])}</span>)}</span>;
  return <span>{t("Added to")} {row.entry_id ? <Link href={`/admin/accounting/journal/${row.entry_id}`}>{row.posted_to.map(accountLabel).join(", ")}</Link> : row.posted_to.map(accountLabel).join(", ")}</span>;
}

/** What the bank changed after the transaction was sorted. */
export function BankChange({ row }: { row: BankTransaction }) {
  const t = useT();
  if (!row.bank_change) return null;
  return <p className="notice warning" role="status">{row.bank_change.removed ? t("The bank has since taken this transaction back. Undo it to remove it from the books.")
    : t("The bank has since corrected this to {amount} on {date}. Undo it and sort it again.", { amount: money(row.bank_change.amount_cents ?? row.amount_cents), date: formatDay(row.bank_change.posted_on ?? row.date, undefined, t.locale) })}</p>;
}

export function UndoSort({ row, feedId }: { row: BankTransaction; feedId: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(undoSort.bind(null, row.id, feedId), {});
  return <form action={action} className="bank-action"><Button size="compact" disabled={pending} aria-label={row.status === "excluded" ? t("Put back {description}", { description: row.description }) : t("Undo {description}", { description: row.description })}>{pending ? t("Working…") : row.status === "excluded" ? t("Put back") : t("Undo")}</Button>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}</form>;
}

export function SortedRow({ row, feedId, manage }: { row: BankTransaction; feedId: number; manage: boolean }) {
  const t = useT();
  return <li className="bank-row">
    <div className="bank-what"><strong><Link href={`/admin/accounting/bank/${row.id}`}>{row.description}</Link></strong>
      <small>{formatDay(row.date, undefined, t.locale)}{row.sorted_by ? ` · ${row.sorted_by}` : ""}</small></div>
    <Amount cents={row.amount_cents} />
    <div className="bank-sort"><Outcome row={row} />{manage && <UndoSort row={row} feedId={feedId} />}</div>
    <BankChange row={row} />
  </li>;
}
