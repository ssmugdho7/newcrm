"use client";
import { useActionState, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { rebuildLedger, saveLedgerSettings } from "@/lib/accounting-actions";
import { accountLabel, basisLabels, months, roleLabels, type AccountGroup, type LedgerSettings, type PostingRole } from "@/lib/accounting";
import type { ExpenseCategory } from "@/lib/finance";
import { paymentMethods } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

const autoLabels = { invoice: "Invoices, when published", credit_note: "Credit notes, when published", payment: "Customer payments", expense: "Expenses" } as const;

export function LedgerSettingsForm({ settings, categories, canManage }: { settings: LedgerSettings; categories: ExpenseCategory[]; canManage: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveLedgerSettings, {});
  const options = (groups: AccountGroup[], selected: number | null) => settings.accounts_list
    .filter((account) => groups.includes(account.group) && (account.active || account.id === selected))
    .map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>);
  const name = (id: number) => settings.accounts_list.find((account) => account.id === id);
  const error = (field: string) => state.fields?.[field]?.[0] && <small className="field-error">{t(state.fields[field][0])}</small>;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <fieldset disabled={!canManage} className="form-stack plain-fieldset">
      <h2>{t("Reports")}</h2>
      <div className="form-grid">
        <label className="field">{t("Default basis")}<select name="basis" defaultValue={settings.basis}>{Object.entries(basisLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>
          <small>{t("Each report can switch basis too.")}</small></label>
        <label className="field">{t("Financial year starts in")}<select name="year_start_month" defaultValue={settings.year_start_month}>{months.map((month, index) => <option key={month} value={index + 1}>{t(month)}</option>)}</select></label>
      </div>
      <h2>{t("Post automatically")}</h2>
      <div className="checkbox-grid">{(Object.keys(autoLabels) as (keyof typeof autoLabels)[]).map((kind) =>
        <label key={kind} className="checkbox-row"><input type="checkbox" name={`auto[${kind}]`} defaultChecked={settings.auto[kind]} /> {t(autoLabels[kind])}</label>)}</div>
      <h2>{t("Accounts they post to")}</h2>
      <div className="form-grid">{(Object.keys(roleLabels) as PostingRole[]).map((role) => <label key={role} className="field">{t(roleLabels[role].label)}
        <select name={`accounts[${role}]`} defaultValue={settings.accounts[role] ?? ""}>
          <option value="">{name(settings.effective[role]) ? t("Built-in: {account}", { account: accountLabel(name(settings.effective[role])!) }) : t("Built-in: created when needed")}</option>{options(roleLabels[role].groups, settings.accounts[role])}</select>
        <small>{t(roleLabels[role].hint)}</small>{error(`accounts.${role}`)}</label>)}</div>
      <details className="form-details">
        <summary>{t("By payment method")}</summary>
        <div className="form-grid">{Object.keys(settings.payment_methods).map((method) => <label key={method} className="field">{t(paymentMethods[method as keyof typeof paymentMethods] ?? method)}
          <input type="hidden" name="method_keys" value={method} />
          <select name={`payment_methods[${method}]`} defaultValue={settings.payment_methods[method] ?? ""}><option value="">{t("Same as “Where payments go”")}</option>{options(["asset"], settings.payment_methods[method])}</select>{error(`payment_methods.${method}`)}</label>)}</div>
      </details>
      <details className="form-details" open>
        <summary>{t("By expense category")}</summary>
        <div className="form-grid">{Object.keys(settings.expense_categories).map((category) => <label key={category} className="field">{t(categories.find(({ key }) => key === category)?.name ?? category)}
          <input type="hidden" name="category_keys" value={category} />
          <select name={`expense_categories[${category}]`} defaultValue={settings.expense_categories[category] ?? ""}><option value="">{t("Same as “Expense account”")}</option>{options(["expense"], settings.expense_categories[category])}</select>{error(`expense_categories.${category}`)}</label>)}</div>
      </details>
      {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      {canManage && <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save settings")}</Button></div>}
    </fieldset>
  </form></Panel>;
}

export function RebuildPanel() {
  const t = useT();
  const [state, action, pending] = useActionState(rebuildLedger, {});
  const [confirmed, setConfirmed] = useState(false);
  return <Panel className="lead-form ledger-rebuild"><form action={action} className="form-stack">
    <h2>{t("Post everything again")}</h2>
    <p>{t("Re-creates the entries of every invoice, credit note, payment and expense with the settings above. Journal entries and transfers stay as they are. Use it after changing accounts, so past records move too.")}</p>
    <label className="checkbox-row"><input type="checkbox" name="confirm" value="yes" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> {t("I understand past reports will change to match these settings")}</label>
    {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions"><Button disabled={pending || !confirmed}><RefreshCw size={16} aria-hidden="true" />{pending ? t("Posting…") : t("Post everything again")}</Button></div>
  </form></Panel>;
}
