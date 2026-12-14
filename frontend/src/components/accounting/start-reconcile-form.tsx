"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { startReconciliation } from "@/lib/accounting-extras-actions";
import { accountLabel, type ReconcileAccount } from "@/lib/accounting";

/** Pick the account and type in the statement's end date and ending balance. */
export function StartReconcileForm({ accounts }: { accounts: ReconcileAccount[] }) {
  const [state, action, pending] = useActionState(startReconciliation, {});
  const open = accounts.filter((account) => account.active && account.in_progress_id === null);
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  if (!open.length) return <p className="muted">Every account already has a reconciliation in progress. Open it from the list above.</p>;
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Account<select name="account_id" required defaultValue={open.length === 1 ? String(open[0].id) : ""}>
        <option value="">Choose the account</option>{open.map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>)}</select>{error("account_id")}</label>
      <label className="field">Statement end date<input type="date" name="statement_date" required />{error("statement_date")}</label>
      <label className="field">Ending balance<span className="money-input"><span aria-hidden="true">$</span><input name="statement_balance" inputMode="decimal" required maxLength={15} placeholder="0.00" /></span>
        <small className="muted">For a credit card, what the statement says you owe.</small>{error("statement_balance_cents")}</label>
    </div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Starting…" : "Start reconciling"}</Button></div>
  </form>;
}
