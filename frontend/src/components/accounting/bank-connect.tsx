"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Landmark, RefreshCw } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { connectBank, disconnectBank, finishBankLink, saveFeed, syncBank, type FinishState } from "@/lib/bank-actions";
import { feedName, type BankConnection, type BankFeed, type FeedAccount } from "@/lib/bank";
import { accountLabel } from "@/lib/accounting";
import { todayInNewYork } from "@/lib/sales";

/** Goes to Plaid's page to sign in to a bank, for the first time or again. */
export function ConnectBank({ connectionId = null, label, variant = "primary" }: { connectionId?: number | null; label: string; variant?: ButtonVariant }) {
  const [state, action, pending] = useActionState(connectBank.bind(null, connectionId), {});
  return <form action={action} className="bank-action">
    <Button variant={variant} disabled={pending}><Landmark size={16} aria-hidden="true" />{pending ? "Opening Plaid…" : label}</Button>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
  </form>;
}

/** Back from Plaid's page: picks up the result once, by itself. */
export function FinishBankLink() {
  const [result, setResult] = useState<FinishState | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(false);
  const check = () => start(async () => { setResult(await finishBankLink()); });
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    start(async () => { setResult(await finishBankLink()); });
  }, []);
  if (!result) return <p className="notice info" role="status">Checking with your bank…</p>;
  return <div className={`notice ${result.done ? "success" : "warning"}`} role="status">
    <p>{result.message}</p>
    {!result.done && <Button size="compact" onClick={check} disabled={pending}>{pending ? "Checking…" : "Check again"}</Button>}
  </div>;
}

/** One connected bank: when it last sent transactions, and what to do when it stopped. */
export function ConnectionRow({ connection, updated, manage, admin }: { connection: BankConnection; updated: string | null; manage: boolean; admin: boolean }) {
  const [state, action, pending] = useActionState(syncBank.bind(null, connection.id), {});
  const name = connection.name ?? "Bank";
  return <li className="bank-connection">
    <div><strong>{name}</strong>
      <small className="muted">{updated ? `Updated ${updated.replace("Just now", "just now")}` : "Not updated yet"}</small>
      {connection.problem && <p className="notice error" role="alert">{connection.problem}{connection.status === "needs_login" && !admin ? " Ask an administrator." : ""}</p>}
      {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>}</div>
    <div className="bank-connection-actions">
      {admin && connection.status === "needs_login" && <ConnectBank connectionId={connection.id} label="Sign in again" />}
      {manage && connection.status === "active" && <form action={action}><Button size="compact" disabled={pending} aria-label={`Refresh ${name}`}><RefreshCw size={15} aria-hidden="true" />{pending ? "Refreshing…" : "Refresh"}</Button></form>}
      {admin && <DeleteDialog quiet label="Disconnect" submitLabel="Disconnect" title={`Disconnect ${name}?`}
        description="No new transactions arrive from this bank, and Plaid stops counting it. Everything already here stays." action={disconnectBank.bind(null, connection.id)} />}
    </div>
  </li>;
}

/** Chooses the account in the books for a newly connected bank account. */
export function FeedSetup({ feed, accounts, firstDay }: { feed: BankFeed; accounts: FeedAccount[]; firstDay: string }) {
  const [state, action, pending] = useActionState(saveFeed.bind(null, feed.id), {});
  const card = feed.kind === "credit_card";
  const choices = accounts.filter((account) => (account.type === "credit_card") === card && !account.connected);
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <li className="bank-setup"><h3>{feedName(feed)}</h3>
    {choices.length ? <form action={action} className="form-stack">
      <div className="form-grid">
        <label className="field">Account in your books<select name="ledger_account_id" required defaultValue="">
          <option value="">Choose the account</option>{choices.map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>)}</select>{error("ledger_account_id")}</label>
        <label className="field">Bring in transactions from<input type="date" name="start_date" required defaultValue={firstDay} max={todayInNewYork()} />{error("start_date")}</label>
      </div>
      {state.message && !state.fields?.ledger_account_id && !state.fields?.start_date && <p className="notice error" role="alert">{state.message}</p>}
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Getting transactions…" : "Start bringing them in"}</Button></div>
    </form> : <p className="muted">Your books have no free {card ? "credit card" : "bank"} account for this one. <Link href="/admin/accounting/accounts/new">Add one</Link>, then come back.</p>}
  </li>;
}

