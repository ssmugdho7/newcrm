"use client";
import Link from "next/link";
import { useActionState } from "react";
import { CheckCheck } from "lucide-react";
import { Button, buttonClass } from "@/components/ui";
import { AccountOptions } from "@/components/accounting/account-options";
import { addToAccount, confirmMatches, undoSort } from "@/lib/bank-actions";
import type { BankTransaction } from "@/lib/bank";
import { accountLabel, money, sourceLabels, type AccountChoice } from "@/lib/accounting";
import { formatDay } from "@/lib/sales";

const Amount = ({ cents }: { cents: number }) => <span className={`bank-amount${cents > 0 ? " in" : ""}`}><span className="visually-hidden">{cents > 0 ? "Money in" : "Money out"} </span>{cents > 0 ? "+" : ""}{money(cents)}</span>;

/** Confirms every sure match on the page in one go. */
export function ConfirmAll({ rows }: { rows: BankTransaction[] }) {
  const items = rows.flatMap((row) => row.match ? [{ id: row.id, entry_id: row.match.entry_id, account_id: row.match.account_id }] : []);
  const [state, action, pending] = useActionState(confirmMatches.bind(null, items), {});
  if (items.length < 2 && !state.message) return null;
  return <form action={action} className="bank-confirm-all">
    {items.length > 1 && <Button disabled={pending}><CheckCheck size={16} aria-hidden="true" />{pending ? "Matching…" : `Confirm all ${items.length} matches`}</Button>}
    {state.message && <p className={`notice ${state.saved ? "success" : "warning"}`} role="status">{state.message}</p>}
  </form>;
}

/** A transaction waiting to be sorted: confirm the match, or pick an account. */
export function ReviewRow({ row, accounts, manage }: { row: BankTransaction; accounts: AccountChoice[]; manage: boolean }) {
  const match = row.match;
  const [confirmed, confirm, confirming] = useActionState(confirmMatches.bind(null, match ? [{ id: row.id, entry_id: match.entry_id, account_id: match.account_id }] : []), {});
  const [added, add, adding] = useActionState(addToAccount.bind(null, row.id, row.amount_cents), {});
  const message = confirmed.message && !confirmed.saved ? confirmed.message : added.message;
  return <li className="bank-row">
    <div className="bank-what"><strong>{row.description}</strong>
      <small>{formatDay(row.date)}{row.check_number ? ` · Check ${row.check_number}` : ""}{row.category ? ` · ${row.category}` : ""}</small>
      {row.note && <small className="bank-note">{row.note}</small>}</div>
    <Amount cents={row.amount_cents} />
    <div className="bank-sort">
      {match ? <div className="bank-match"><span className="pill pill-won">Match</span>
        <span>{match.memo ?? sourceLabels[match.source_type]}<small>{sourceLabels[match.source_type]} · {formatDay(match.date)}{match.customer ? ` · ${match.customer}` : ""}</small></span>
        {manage && <form action={confirm}><Button variant="primary" size="compact" disabled={confirming} aria-label={`Confirm the match for ${row.description}`}>{confirming ? "Matching…" : "Confirm"}</Button></form>}</div>
        : manage && <form action={add} className="bank-add">
          {/* Keyed: a suggestion that arrives when the list refreshes replaces the untouched choice. */}
          <select key={row.suggested_account_id ?? 0} name="account_id" required defaultValue={row.suggested_account_id ?? ""} aria-label={`Account for ${row.description}`}>
            <option value="">{(row.possible ?? 0) > 1 ? `${row.possible} possible matches, or choose an account` : "Choose an account"}</option><AccountOptions accounts={accounts} moneyIn={row.amount_cents > 0} /></select>
          <Button size="compact" variant={row.suggested_account_id ? "primary" : "secondary"} disabled={adding} aria-label={`Add ${row.description}`}>{adding ? "Adding…" : "Add"}</Button></form>}
      <Link href={`/admin/accounting/bank/${row.id}`} className={buttonClass({ variant: "ghost", size: "compact" })} aria-label={`${manage ? "More for" : "Open"} ${row.description}`}>{manage ? "More" : "Open"}</Link>
    </div>
    {message && <p className="notice error" role="alert">{message}</p>}
  </li>;
}

/** What a sorted transaction became in the books. */
export function Outcome({ row }: { row: BankTransaction }) {
  if (row.status === "excluded") return <span>Left out of the books</span>;
  if (row.matched.length) return <span>Matched to {row.matched.map((item, index) => <span key={index}>{index > 0 && ", "}
    {item.entry_id ? <Link href={`/admin/accounting/journal/${item.entry_id}`}>{item.memo ?? sourceLabels[item.source_type]}</Link> : sourceLabels[item.source_type]}</span>)}</span>;
  return <span>Added to {row.entry_id ? <Link href={`/admin/accounting/journal/${row.entry_id}`}>{row.posted_to.map(accountLabel).join(", ")}</Link> : row.posted_to.map(accountLabel).join(", ")}</span>;
}

/** What the bank changed after the transaction was sorted. */
export function BankChange({ row }: { row: BankTransaction }) {
  if (!row.bank_change) return null;
  return <p className="notice warning" role="status">{row.bank_change.removed ? "The bank has since taken this transaction back. Undo it to remove it from the books."
    : `The bank has since corrected this to ${money(row.bank_change.amount_cents ?? row.amount_cents)} on ${formatDay(row.bank_change.posted_on ?? row.date)}. Undo it and sort it again.`}</p>;
}

export function UndoSort({ row, feedId }: { row: BankTransaction; feedId: number }) {
  const [state, action, pending] = useActionState(undoSort.bind(null, row.id, feedId), {});
  return <form action={action} className="bank-action"><Button size="compact" disabled={pending} aria-label={`${row.status === "excluded" ? "Put back" : "Undo"} ${row.description}`}>{pending ? "Working…" : row.status === "excluded" ? "Put back" : "Undo"}</Button>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}</form>;
}

export function SortedRow({ row, feedId, manage }: { row: BankTransaction; feedId: number; manage: boolean }) {
  return <li className="bank-row">
    <div className="bank-what"><strong><Link href={`/admin/accounting/bank/${row.id}`}>{row.description}</Link></strong>
      <small>{formatDay(row.date)}{row.sorted_by ? ` · ${row.sorted_by}` : ""}</small></div>
    <Amount cents={row.amount_cents} />
    <div className="bank-sort"><Outcome row={row} />{manage && <UndoSort row={row} feedId={feedId} />}</div>
    <BankChange row={row} />
  </li>;
}
