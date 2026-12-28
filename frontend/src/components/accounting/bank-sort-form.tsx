"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, IconButton, Panel, buttonClass } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { AccountOptions } from "@/components/accounting/account-options";
import { leaveOut, sortTransaction } from "@/lib/bank-actions";
import type { BankDetail } from "@/lib/bank";
import { accountLabel, money, sourceLabels } from "@/lib/accounting";
import { formatDay, parseSignedCents } from "@/lib/sales";

type Line = { key: number; account: string; amount: string; description: string };

/** Tick the entries a transaction matches, add what's left to accounts, until nothing is left. */
export function BankSortForm({ transaction, accounts, searched }: { transaction: BankDetail["data"]; accounts: BankDetail["meta"]["accounts"]; searched: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(sortTransaction.bind(null, transaction.id, transaction.feed.id), {});
  const [left, leave, leaving] = useActionState(leaveOut.bind(null, transaction.id, transaction.feed.id), {});
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [lines, setLines] = useState<Line[]>([{ key: 0, account: transaction.suggested_account_id ? String(transaction.suggested_account_id) : "", amount: "", description: "" }]);
  const total = transaction.amount_cents, moneyIn = total > 0;
  const key = (item: { entry_id: number; account_id: number }) => `${item.entry_id}:${item.account_id}`;
  const matched = transaction.candidates.filter((item) => ticked.has(key(item))).reduce((sum, item) => sum + item.amount_cents, 0);
  // People type amounts in the transaction's own direction: 25 on a withdrawal is $25 out.
  const typed = (line: Line) => { const cents = parseSignedCents(line.amount); return cents === null ? null : moneyIn ? cents : -cents; };
  const filled = lines.reduce((sum, line) => sum + (typed(line) ?? 0), 0);
  // One line may be left blank: it takes whatever is left.
  const blank = lines.find((line) => line.account && !line.amount.trim());
  const rest = total - matched - filled;
  const cents = (line: Line) => line === blank ? rest : typed(line) ?? 0;
  const remaining = blank ? 0 : rest;
  const invalid = lines.some((line) => typed(line) === null);
  const update = (at: number, patch: Partial<Line>) => setLines(lines.map((line) => line.key === at ? { ...line, ...patch } : line));
  const toggle = (value: string) => { const next = new Set(ticked); if (next.has(value)) next.delete(value); else next.add(value); setTicked(next); };
  const direction = (value: number) => money(moneyIn ? value : -value);
  return <>
    <Panel className="lead-form">
      <form className="filter-bar bank-book-search" action={`/admin/accounting/bank/${transaction.id}`} role="search">
        <label className="search-field"><span className="visually-hidden">{t("Search the books")}</span><input name="q" maxLength={100} placeholder={t("Search payments, expenses, checks…")} /></label>
        <button className="button secondary">{t("Search")}</button>{searched && <Link href={`/admin/accounting/bank/${transaction.id}`} className="button ghost">{t("Clear")}</Link>}
      </form>
      <form action={action} className="form-stack">
        <fieldset className="plain-fieldset"><legend><strong>{t("Is it already in the books?")}</strong></legend>
          <p className="muted">{t("Tick what it matches. One deposit can cover several payments.")}</p>
          {transaction.candidates.length ? <ul className="reconcile-lines bank-candidates">{transaction.candidates.map((item) => <li key={key(item)} className={ticked.has(key(item)) ? "ticked" : undefined}>
            <label><input type="checkbox" name="match" value={key(item)} checked={ticked.has(key(item))} onChange={() => toggle(key(item))} />
              <span className="reconcile-what"><strong>{item.memo ?? t(sourceLabels[item.source_type])}</strong>
                <small>{formatDay(item.date, undefined, t.locale)} · {t(sourceLabels[item.source_type])}{item.customer ? ` · ${item.customer}` : ""} · {accountLabel(item.account)}</small></span>
              <span className={`reconcile-amount${item.amount_cents < 0 ? " out" : ""}`}>{money(item.amount_cents)}</span></label></li>)}</ul>
            : <p className="notice info">{t(searched ? "Nothing in the books matches that search." : moneyIn ? "No money in in the books is close to this date. Search to look further." : "No money out in the books is close to this date. Search to look further.")}</p>}
        </fieldset>
        <fieldset className="journal-lines"><legend>{t("Add the rest to an account")}</legend>
          <p className="muted">{t(moneyIn ? "If a customer paid an invoice, record the payment on the invoice first, then match it here. For a fee taken out of a deposit, type it with a minus." : "Leave one amount blank and it takes whatever is left.")}</p>
          <ol>{lines.map((line, index) => <li key={line.key} className="journal-line check-line">
            <label className="field">{t("Account")}<select name="split_account" value={line.account} onChange={(event) => update(line.key, { account: event.target.value })} aria-label={t("Line {line} account", { line: index + 1 })}>
              <option value="">{t("None")}</option><AccountOptions accounts={accounts} moneyIn={moneyIn} /></select></label>
            <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input inputMode="decimal" maxLength={13} value={line.amount} aria-label={t("Line {line} amount", { line: index + 1 })}
              placeholder={line === blank ? (moneyIn ? rest / 100 : -rest / 100).toFixed(2) : "0.00"} onChange={(event) => update(line.key, { amount: event.target.value })} /></span></label>
            <input type="hidden" name="split_cents" value={cents(line)} />
            <label className="field">{t("Note")}<input name="split_description" maxLength={255} value={line.description} onChange={(event) => update(line.key, { description: event.target.value })} /></label>
            <IconButton type="button" aria-label={t("Remove line {line}", { line: index + 1 })} disabled={lines.length <= 1} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}><X size={16} /></IconButton>
          </li>)}</ol>
          <div className="journal-totals">
            <Button type="button" size="compact" disabled={lines.length >= 30} onClick={() => setLines([...lines, { key: Math.max(...lines.map((line) => line.key)) + 1, account: "", amount: "", description: "" }])}><Plus size={16} aria-hidden="true" />{t("Add line")}</Button>
            <span aria-live="polite" className={remaining === 0 && !invalid ? "balanced" : "unbalanced"}>{invalid ? t("Enter amounts like 125.50") : remaining === 0 ? t("Nothing left to place") : t("{amount} left to place", { amount: direction(remaining) })}</span>
          </div>
        </fieldset>
        <label className="field">{t("Note (optional)")}<input name="note" maxLength={255} placeholder={t("Shown with the entry in the journal")} /></label>
        {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
        <div className="form-actions"><Link className={buttonClass()} href={`/admin/accounting/bank?feed=${transaction.feed.id}`}>{t("Cancel")}</Link>
          <Button variant="primary" disabled={pending || invalid || remaining !== 0}>{pending ? t("Saving…") : t("Save")}</Button></div>
      </form>
    </Panel>
    <Panel className="lead-form bank-leave-out"><h2>{t("Doesn't belong in the books?")}</h2>
      <p className="muted">{t("Leave out a duplicate or a personal charge. You can put it back later.")}</p>
      <form action={leave}><Button disabled={leaving}>{leaving ? t("Leaving out…") : t("Leave it out")}</Button></form>
      {left.message && <p className="notice error" role="alert">{t(left.message)}</p>}
    </Panel>
  </>;
}
