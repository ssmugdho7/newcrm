"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, IconButton, Panel, buttonClass } from "@/components/ui";
import { saveCheck } from "@/lib/accounting-extras-actions";
import { accountLabel, money, type AccountGroup, type CheckOptions, type LedgerCheck } from "@/lib/accounting";
import { parseCents, todayInNewYork } from "@/lib/sales";

type Line = { key: number; account: string; amount: string; description: string };
const groupNames: Record<AccountGroup, string> = { expense: "Expenses", asset: "Assets", liability: "Liabilities", equity: "Equity", income: "Income" };
const amount = (cents: number) => cents ? (cents / 100).toFixed(2) : "";

/** Write or change a check: the bank it's drawn on, who it pays, and what it pays for. */
export function CheckForm({ check, options }: { check?: LedgerCheck; options: CheckOptions }) {
  const [state, action, pending] = useActionState(saveCheck.bind(null, check?.id ?? null), {});
  const banks = options.banks.filter((bank) => bank.active || bank.id === check?.bank?.id);
  const [bank, setBank] = useState(String(check?.bank?.id ?? (banks.length === 1 ? banks[0].id : "")));
  const [vendor, setVendor] = useState(String(check?.vendor?.id ?? ""));
  const [payee, setPayee] = useState(check?.payee ?? "");
  const [address, setAddress] = useState(check?.payee_address ?? "");
  const used = new Set(check?.lines?.map((line) => line.account_id) ?? []);
  const choices = options.accounts.filter((account) => (account.active || used.has(account.id)) && String(account.id) !== bank);
  const [lines, setLines] = useState<Line[]>(() => check?.lines?.length
    ? check.lines.map((line, key) => ({ key, account: String(line.account_id), amount: amount(line.amount_cents), description: line.description ?? "" }))
    : [{ key: 0, account: "", amount: "", description: "" }]);
  const update = (key: number, patch: Partial<Line>) => setLines(lines.map((line) => line.key === key ? { ...line, ...patch } : line));
  const total = lines.reduce((sum, line) => sum + (parseCents(line.amount) ?? 0), 0);
  const next = options.banks.find((item) => String(item.id) === bank)?.next_check_number;
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const lineError = (index: number) => Object.entries(state.fields ?? {}).find(([field]) => field.startsWith(`lines.${index}.`))?.[1]?.[0];
  const pickVendor = (value: string) => {
    setVendor(value);
    const found = options.vendors.find((item) => String(item.id) === value);
    if (found) { setPayee(found.name); setAddress(found.address ?? ""); }
  };
  if (!banks.length) return <Panel><div className="empty-state"><h3>Add a bank account first</h3>
    <p>Checks are drawn on an account of the Bank type. Add your checking account to the chart of accounts, then come back.</p>
    <Link href="/admin/accounting/accounts/new" className={buttonClass({ variant: "primary" })}>Add account</Link></div></Panel>;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Bank account<select name="ledger_account_id" value={bank} onChange={(event) => setBank(event.target.value)} required>
        <option value="">Choose the account</option>{banks.map((item) => <option key={item.id} value={item.id}>{accountLabel(item)}</option>)}</select>{error("ledger_account_id")}</label>
      <label className="field">Check number<input name="check_number" inputMode="numeric" maxLength={9} defaultValue={check?.check_number ?? ""} placeholder={next ? `Next is ${next}` : "Given automatically"} />{error("check_number")}</label>
      <label className="field">Date<input type="date" name="check_date" required defaultValue={check?.date ?? todayInNewYork()} />{error("check_date")}</label>
    </div>
    {options.vendors.length > 0 && <label className="field">From your vendors (optional)<select name="vendor_id" value={vendor} onChange={(event) => pickVendor(event.target.value)}>
      <option value="">Not a vendor</option>{options.vendors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    <div className="form-grid">
      <label className="field">Pay to the order of<input name="payee" required maxLength={150} value={payee} onChange={(event) => setPayee(event.target.value)} autoComplete="off" />{error("payee")}</label>
      <label className="field">Memo<input name="memo" maxLength={255} defaultValue={check?.memo ?? ""} placeholder="Shown on the check" />{error("memo")}</label>
    </div>
    <label className="field">Payee address (optional)<textarea name="payee_address" rows={3} maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="For window envelopes" /></label>
    <fieldset className="journal-lines">
      <legend>What it pays for</legend>
      <ol>{lines.map((line, index) => <li key={line.key} className="journal-line check-line">
        <label className="field">Account<select name="line_account" value={line.account} onChange={(event) => update(line.key, { account: event.target.value })} required aria-label={`Line ${index + 1} account`}>
          <option value="">Choose an account</option>
          {(["expense", "asset", "liability", "equity", "income"] as AccountGroup[]).map((group) => <optgroup key={group} label={groupNames[group]}>
            {choices.filter((account) => account.group === group).map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>)}</optgroup>)}
        </select></label>
        <label className="field">Amount<span className="money-input"><span aria-hidden="true">$</span><input name="line_amount" inputMode="decimal" required maxLength={13} value={line.amount} placeholder="0.00"
          onChange={(event) => update(line.key, { amount: event.target.value })} /></span></label>
        <label className="field">Note<input name="line_description" maxLength={255} value={line.description} onChange={(event) => update(line.key, { description: event.target.value })} /></label>
        <IconButton type="button" aria-label={`Remove line ${index + 1}`} disabled={lines.length <= 1} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}><X size={16} /></IconButton>
        {lineError(index) && <small className="field-error">{lineError(index)}</small>}
      </li>)}</ol>
      <div className="journal-totals">
        <Button type="button" size="compact" disabled={lines.length >= 30} onClick={() => setLines([...lines, { key: Math.max(...lines.map((line) => line.key)) + 1, account: "", amount: "", description: "" }])}><Plus size={16} aria-hidden="true" />Add line</Button>
        <span aria-live="polite">Check total <strong>{money(total)}</strong></span>
      </div>
      {error("lines")}
    </fieldset>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions">
      <Link className={buttonClass()} href={check ? `/admin/accounting/checks/${check.id}` : "/admin/accounting/checks"}>Cancel</Link>
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : check ? "Save check" : "Write check"}</Button>
    </div>
  </form></Panel>;
}
