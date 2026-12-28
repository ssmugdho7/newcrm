"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, IconButton, Panel, buttonClass } from "@/components/ui";
import { saveEntry } from "@/lib/accounting-actions";
import { accountLabel, money, type AccountGroup, type LedgerAccount, type LedgerEntry } from "@/lib/accounting";
import { parseCents, todayInNewYork } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Props = { entry?: LedgerEntry; kind: "journal" | "transfer"; accounts: LedgerAccount[]; groups: Record<AccountGroup, string> };
type Line = { key: number; account: string; debit: string; credit: string; description: string };
const amount = (cents: number) => cents ? (cents / 100).toFixed(2) : "";

function AccountSelect({ name, value, onChange, accounts, groups, label }: { name: string; value: string; onChange: (value: string) => void; accounts: LedgerAccount[]; groups: Record<AccountGroup, string>; label: string }) {
  const t = useT();
  return <select name={name} value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} required>
    <option value="">{t("Choose an account")}</option>
    {(Object.keys(groups) as AccountGroup[]).map((group) => <optgroup key={group} label={t(groups[group])}>
      {accounts.filter((account) => account.group === group).map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>)}</optgroup>)}
  </select>;
}

export function JournalForm({ entry, kind, accounts, groups }: Props) {
  const t = useT();
  const [state, action, pending] = useActionState(saveEntry.bind(null, entry?.id ?? null, kind), {});
  // Inactive accounts stay listed only where an existing line already uses them.
  const used = new Set(entry?.lines.map((line) => line.account.id) ?? []);
  const choices = accounts.filter((account) => account.active || used.has(account.id));
  const [lines, setLines] = useState<Line[]>(() => entry && kind === "journal"
    ? entry.lines.map((line, index) => ({ key: index, account: String(line.account.id), debit: amount(line.debit_cents), credit: amount(line.credit_cents), description: line.description ?? "" }))
    : [0, 1].map((key) => ({ key, account: "", debit: "", credit: "", description: "" })));
  const transferFrom = entry?.lines.find((line) => line.credit_cents > 0), transferTo = entry?.lines.find((line) => line.debit_cents > 0);
  const [from, setFrom] = useState(transferFrom ? String(transferFrom.account.id) : "");
  const [to, setTo] = useState(transferTo ? String(transferTo.account.id) : "");
  const update = (key: number, patch: Partial<Line>) => setLines(lines.map((line) => line.key === key ? { ...line, ...patch } : line));
  const sum = (field: "debit" | "credit") => lines.reduce((total, line) => total + (parseCents(line[field]) ?? 0), 0);
  const debits = sum("debit"), credits = sum("credit");
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const lineError = (index: number) => Object.entries(state.fields ?? {}).find(([field]) => field.startsWith(`lines.${index}.`))?.[1]?.[0];
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Date")}<input type="date" name="entry_date" required defaultValue={entry?.date ?? todayInNewYork()} />{error("entry_date")}</label>
      <label className="field">{t("Number (optional)")}<input name="number" maxLength={60} defaultValue={entry?.number ?? ""} placeholder={t("Given automatically")} /></label>
    </div>
    <label className="field">{t("Memo")}<input name="memo" maxLength={500} defaultValue={entry?.memo ?? ""} placeholder={kind === "transfer" ? t("Moved cash to the bank") : t("What this entry records")} />{error("memo")}</label>
    {kind === "transfer" ? <div className="form-grid">
      <label className="field">{t("From")}<AccountSelect name="from_account_id" value={from} onChange={setFrom} accounts={choices} groups={groups} label={t("From account")} />{error("from_account_id")}</label>
      <label className="field">{t("To")}<AccountSelect name="to_account_id" value={to} onChange={setTo} accounts={choices} groups={groups} label={t("To account")} />{error("to_account_id")}</label>
      <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={13} defaultValue={amount(entry?.total_cents ?? 0)} placeholder="0.00" /></span>{error("amount_cents")}</label>
    </div> : <fieldset className="journal-lines">
      <legend>{t("Lines")}</legend>
      <p className="muted">{t("Each line takes a debit or a credit. Debits and credits must add up to the same amount.")}</p>
      <ol>{lines.map((line, index) => <li key={line.key} className="journal-line">
        <label className="field">{t("Account")}<AccountSelect name="line_account" value={line.account} onChange={(value) => update(line.key, { account: value })} accounts={choices} groups={groups} label={t("Line {index} account", { index: index + 1 })} /></label>
        <label className="field">{t("Debit")}<span className="money-input"><span aria-hidden="true">$</span><input name="line_debit" inputMode="decimal" maxLength={13} value={line.debit} placeholder="0.00"
          onChange={(event) => update(line.key, { debit: event.target.value, credit: event.target.value ? "" : line.credit })} /></span></label>
        <label className="field">{t("Credit")}<span className="money-input"><span aria-hidden="true">$</span><input name="line_credit" inputMode="decimal" maxLength={13} value={line.credit} placeholder="0.00"
          onChange={(event) => update(line.key, { credit: event.target.value, debit: event.target.value ? "" : line.debit })} /></span></label>
        <label className="field">{t("Note")}<input name="line_description" maxLength={255} value={line.description} onChange={(event) => update(line.key, { description: event.target.value })} /></label>
        <IconButton type="button" aria-label={t("Remove line {index}", { index: index + 1 })} disabled={lines.length <= 2} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}><X size={16} /></IconButton>
        {lineError(index) && <small className="field-error">{t(lineError(index))}</small>}
      </li>)}</ol>
      <div className="journal-totals">
        <Button type="button" size="compact" disabled={lines.length >= 50} onClick={() => setLines([...lines, { key: Math.max(...lines.map((line) => line.key)) + 1, account: "", debit: "", credit: "", description: "" }])}><Plus size={16} aria-hidden="true" />{t("Add line")}</Button>
        <span>{t("Debits")} <strong>{money(debits)}</strong></span><span>{t("Credits")} <strong>{money(credits)}</strong></span>
        <span className={debits === credits && debits > 0 ? "balanced" : "unbalanced"} aria-live="polite">{debits === credits ? (debits > 0 ? t("Balanced") : "") : t("Off by {amount}", { amount: money(Math.abs(debits - credits)) })}</span>
      </div>
      {error("lines")}
    </fieldset>}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      <Link className={buttonClass()} href={entry ? `/admin/accounting/journal/${entry.id}` : "/admin/accounting/journal"}>{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : entry ? t("Save entry") : kind === "transfer" ? t("Record transfer") : t("Add entry")}</Button>
    </div>
  </form></Panel>;
}
