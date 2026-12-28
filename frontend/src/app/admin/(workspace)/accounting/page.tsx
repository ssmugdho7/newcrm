import Link from "@/platform/link";
import { Landmark, Plus } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, money, type AccountGroup, type ChartOfAccounts, type LedgerAccount } from "@/lib/accounting";
import { can } from "@/lib/crm";

export const generateMetadata = translatedTitle("Accounting");
const notices: Record<string, string> = { "account-added": "Account added.", "account-updated": "Account saved.", "account-deleted": "Account deleted." };

export default async function ChartOfAccountsPage({ searchParams }: { searchParams: Promise<{ saved?: string; show?: string }> }) {
  const t = await getT();
  const user = await requirePermission("accounting.view");
  const { saved, show } = await searchParams;
  const { data, meta } = await crmApi<ChartOfAccounts>("/accounting/accounts");
  const showInactive = show === "all";
  const accounts = data.filter((account) => showInactive || account.active);
  const typeLabel = Object.fromEntries(meta.types.map((type) => [type.key, type.label]));
  const children = (parent: LedgerAccount) => accounts.filter((account) => account.parent_id === parent.id);
  const inactiveCount = data.filter((account) => !account.active).length;
  const row = (account: LedgerAccount, child = false) => <tr key={account.id} className={account.active ? undefined : "muted-row"}>
    <th scope="row" className={child ? "indent" : undefined}><Link href={`/admin/accounting/accounts/${account.id}`}>{accountLabel(account)}</Link>
      {account.built_in && <small className="pill">{t("Built-in")}</small>}{!account.active && <small className="pill">{t("Inactive")}</small>}
      {account.detail_type && ![account.name, typeLabel[account.type]].some((label) => label?.toLowerCase() === account.detail_type?.toLowerCase()) && <div><small>{t(account.detail_type)}</small></div>}</th>
    <td>{t(typeLabel[account.type] ?? account.type)}</td>
    <td className="numeric"><Link href={`/admin/accounting/reports?report=general-ledger&account=${account.id}`} aria-label={t("{name} history", { name: account.name })}>{money(account.balance_cents ?? 0)}</Link></td>
  </tr>;
  return <>
    <div className="page-heading"><div><h1>{t("Accounting")}</h1><p>{t("Your books: accounts, what moved between them, and where the business stands.")}</p></div>
      {can(user, "accounting.manage") && <div className="heading-actions">
        <Link href="/admin/accounting/journal/new" className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("Journal entry")}</Link>
        <Link href="/admin/accounting/accounts/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Add account")}</Link></div>}</div>
    <AccountingTabs current="/admin/accounting" />
    {saved && notices[saved] && <p className="notice success" role="status">{t(notices[saved])}</p>}
    {data.length === 0 ? <Panel><div className="empty-state"><Landmark size={28} /><h3>{t("No accounts yet")}</h3><p>{t("Add the accounts your business uses, or import the old CRM's chart.")}</p></div></Panel> : null}
    {(Object.keys(meta.groups) as AccountGroup[]).map((group) => {
      const top = accounts.filter((account) => account.group === group && (account.parent_id === null || !accounts.some((parent) => parent.id === account.parent_id)));
      if (!top.length) return null;
      return <section key={group} className="ledger-group" aria-labelledby={`group-${group}`}>
        <h2 id={`group-${group}`}>{t(meta.groups[group])}</h2>
        <Panel><DataTable label={t(meta.groups[group])}><thead><tr><th>{t("Account")}</th><th>{t("Type")}</th><th className="numeric">{t("Balance today")}</th></tr></thead>
          <tbody>{top.flatMap((account) => [row(account), ...children(account).map((child) => row(child, true))])}</tbody></DataTable></Panel>
      </section>;
    })}
    {inactiveCount > 0 && <p className="muted">{showInactive ? <Link href="/admin/accounting">{t("Hide inactive accounts")}</Link> : <Link href="/admin/accounting?show=all">{inactiveCount === 1 ? t("Show {inactiveCount} inactive account", { inactiveCount }) : t("Show {inactiveCount} inactive accounts", { inactiveCount })}</Link>}</p>}
  </>;
}
