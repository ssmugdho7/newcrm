"use client";
import Link from "@/platform/link";
import { useActionState, useMemo, useState } from "react";
import { Button, Panel } from "@/components/ui";
import { saveReconciliation } from "@/lib/accounting-extras-actions";
import { money, sourceLabels, type Reconciliation } from "@/lib/accounting";
import { formatDay, parseSignedCents } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

/** Tick each line that appears on the statement until the difference is zero, then finish. */
export function ReconcileForm({ reconciliation }: { reconciliation: Reconciliation }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveReconciliation.bind(null, reconciliation.id), {});
  const [cleared, setCleared] = useState(() => new Set(reconciliation.lines.filter((line) => line.cleared).map((line) => line.id)));
  const [balance, setBalance] = useState((reconciliation.statement_balance_cents / 100).toFixed(2));
  const statement = parseSignedCents(balance);
  const ticked = useMemo(() => reconciliation.lines.filter((line) => cleared.has(line.id)), [cleared, reconciliation.lines]);
  const inflow = ticked.filter((line) => line.amount_cents > 0).reduce((sum, line) => sum + line.amount_cents, 0);
  const outflow = ticked.filter((line) => line.amount_cents < 0).reduce((sum, line) => sum - line.amount_cents, 0);
  const clearedBalance = reconciliation.opening_balance_cents + inflow - outflow;
  const difference = statement === null ? null : statement - clearedBalance;
  const card = reconciliation.account.type === "credit_card";
  const toggle = (id: number) => { const next = new Set(cleared); if (next.has(id)) next.delete(id); else next.add(id); setCleared(next); };
  const shown = reconciliation.lines.filter((line) => line.on_feed && !cleared.has(line.id)).map((line) => line.id);
  const all = reconciliation.lines.length > 0 && cleared.size === reconciliation.lines.length;
  return <form action={action} className="form-stack">
    <Panel className="lead-form">
      <div className="form-grid">
        <label className="field">{t("Statement end date")}<input type="date" name="statement_date" required defaultValue={reconciliation.statement_date} /></label>
        <label className="field">{t("Ending balance")}<span className="money-input"><span aria-hidden="true">$</span><input name="statement_balance" inputMode="decimal" required maxLength={15} value={balance} onChange={(event) => setBalance(event.target.value)} /></span></label>
      </div>
      <dl className="reconcile-totals" aria-live="polite">
        <div><dt>{t("Opening balance")}</dt><dd>{money(reconciliation.opening_balance_cents)}</dd></div>
        <div><dt>{card ? t("Charges ticked") : t("Money in ticked")}</dt><dd>{money(inflow)}</dd></div>
        <div><dt>{card ? t("Payments ticked") : t("Money out ticked")}</dt><dd>{money(-outflow)}</dd></div>
        <div><dt>{t("Cleared balance")}</dt><dd>{money(clearedBalance)}</dd></div>
        <div className={difference === 0 ? "balanced" : "unbalanced"}><dt>{t("Difference")}</dt><dd>{difference === null ? "—" : money(difference)}</dd></div>
      </dl>
    </Panel>
    <Panel>
      {reconciliation.lines.length ? <>
        <div className="reconcile-head"><label className="checkbox-row"><input type="checkbox" checked={all} onChange={() => setCleared(all ? new Set() : new Set(reconciliation.lines.map((line) => line.id)))} />{t("Tick everything")}</label>
          {shown.length > 0 && <Button type="button" size="compact" onClick={() => setCleared(new Set([...cleared, ...shown]))}>{t("Tick the {count} the bank feed shows", { count: shown.length })}</Button>}
          <span className="muted">{t("{size} of {count} ticked", { size: cleared.size, count: reconciliation.lines.length })}</span></div>
        <ul className="reconcile-lines">{reconciliation.lines.map((line) => <li key={line.id} className={cleared.has(line.id) ? "ticked" : undefined}>
          <label>
            <input type="checkbox" name="cleared" value={line.id} checked={cleared.has(line.id)} onChange={() => toggle(line.id)} />
            <span className="reconcile-what"><strong>{line.memo ?? line.description ?? t(sourceLabels[line.source_type])}</strong>
              <small>{formatDay(line.date, undefined, t.locale)} · {t(sourceLabels[line.source_type])}{line.number ? ` · ${line.number}` : ""}</small></span>
            <span className={`reconcile-amount${line.amount_cents < 0 ? " out" : ""}`}>{money(line.amount_cents)}</span>
          </label>
          <Link href={`/admin/accounting/journal/${line.entry_id}`} className="reconcile-open" aria-label={t("Open entry from {date}", { date: formatDay(line.date, undefined, t.locale) })}>{t("Open")}</Link>
        </li>)}</ul>
        {reconciliation.truncated && <p className="muted">{t("Showing the first 2,000 lines. Reconcile in shorter statement periods to see the rest.")}</p>}
      </> : <div className="empty-state"><h3>{t("Nothing to tick")}</h3><p>{t("No uncleared lines on this account up to the statement date.")}</p></div>}
    </Panel>
    {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      <Link href="/admin/accounting/reconcile" className="button secondary">{t("Back")}</Link>
      <Button name="intent" value="save" disabled={pending}>{t("Save for later")}</Button>
      <Button variant="primary" name="intent" value="finish" disabled={pending || difference !== 0}>{pending ? t("Saving…") : t("Finish")}</Button>
    </div>
  </form>;
}
