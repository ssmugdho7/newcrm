"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Upload } from "lucide-react";
import { Button, buttonClass } from "@/components/ui";
import { importStatement } from "@/lib/bank-actions";
import type { FeedAccount } from "@/lib/bank";
import { accountLabel } from "@/lib/accounting";

/** Uploads the CSV file a bank or card lets people download. */
export function BankImportForm({ accounts, account }: { accounts: FeedAccount[]; account: string }) {
  const [state, action, pending] = useActionState(importStatement, {});
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <form action={action} className="form-stack">
    <label className="field">Account in your books<select name="ledger_account_id" required defaultValue={account || (accounts.length === 1 ? String(accounts[0].id) : "")}>
      <option value="">Choose the account</option>{accounts.map((item) => <option key={item.id} value={item.id}>{accountLabel(item)}</option>)}</select>{error("ledger_account_id")}</label>
    <label className="field">CSV file from your bank<input type="file" name="file" accept=".csv,text/csv" required />
      <small className="muted">On the bank&apos;s website, open the account, choose Download or Export, and pick CSV. Up to 5,000 transactions. A file that overlaps the last one is fine: nothing comes in twice.</small>{error("file")}</label>
    <label className="field">In the file, money going out is shown<select name="money_out" defaultValue="minus">
      <option value="minus">With a minus sign, or in its own column (most banks)</option>
      <option value="plus">Without a minus sign (American Express, Discover)</option></select></label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions"><Link className={buttonClass()} href="/admin/accounting/bank">Cancel</Link>
      <Button variant="primary" disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? "Bringing them in…" : "Bring them in"}</Button></div>
  </form>;
}
