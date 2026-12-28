"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteAccount, saveAccount } from "@/lib/accounting-actions";
import { accountLabel, type AccountGroup, type AccountType, type LedgerAccount } from "@/lib/accounting";
import { useT } from "@/components/i18n-provider";

type Props = { account?: LedgerAccount; accounts: LedgerAccount[]; types: AccountType[]; groups: Record<AccountGroup, string> };

export function AccountForm({ account, accounts, types, groups }: Props) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAccount.bind(null, account?.id ?? null), {});
  const [type, setType] = useState(account?.type ?? "expenses");
  const [detail, setDetail] = useState(account?.detail_type ?? "");
  const current = types.find((option) => option.key === type);
  const details = current ? [...current.details] : [];
  if (detail && !details.includes(detail)) details.unshift(detail);
  const parents = accounts.filter((option) => option.type === type && option.parent_id === null && option.id !== account?.id && option.active);
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Account name")}<input name="name" required maxLength={120} defaultValue={account?.name ?? ""} placeholder={t("Job materials")} />{error("name")}</label>
      <label className="field">{t("Number (optional)")}<input name="number" maxLength={20} pattern="[A-Za-z0-9.\-]+" defaultValue={account?.number ?? ""} placeholder="5100" inputMode="numeric" />{error("number")}</label>
      <label className="field">{t("Type")}<select name="type" value={type} disabled={account?.built_in} onChange={(event) => { setType(event.target.value); setDetail(""); }}>
        {(Object.keys(groups) as AccountGroup[]).map((group) => <optgroup key={group} label={t(groups[group])}>
          {types.filter((option) => option.group === group).map((option) => <option key={option.key} value={option.key}>{t(option.label)}</option>)}</optgroup>)}
      </select>{account?.built_in && <><input type="hidden" name="type" value={type} /><small>{t("Built-in accounts keep their type.")}</small></>}{error("type")}</label>
      <label className="field">{t("Detail type")}<select name="detail_type" value={detail} onChange={(event) => setDetail(event.target.value)}>
        <option value="">{t("None")}</option>{details.map((option) => <option key={option} value={option}>{t(option)}</option>)}</select>{error("detail_type")}</label>
      <label className="field">{t("Sub-account of")}<select name="parent_id" defaultValue={account?.parent_id ?? ""} key={type}>
        <option value="">{t("Nothing: it's a main account")}</option>{parents.map((option) => <option key={option.id} value={option.id}>{accountLabel(option)}</option>)}</select>{error("parent_id")}</label>
    </div>
    <label className="field">{t("Description")}<textarea name="description" rows={2} maxLength={500} defaultValue={account?.description ?? ""} />{error("description")}</label>
    {account && <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={account.active} /> {t("Active: can be used in new journal entries")}</label>}
    {error("active")}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      {account && !account.built_in && !account.in_use && <DeleteDialog label={t("Delete")} title={t("Delete this account?")} description={t("It has no entries, so nothing else changes. This can't be undone.")} action={deleteAccount.bind(null, account.id)} quiet />}
      <Link className={buttonClass()} href="/admin/accounting">{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : account ? t("Save account") : t("Add account")}</Button>
    </div>
  </form></Panel>;
}
