import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { AccountForm } from "@/components/accounting/account-form";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, money, type ChartOfAccounts } from "@/lib/accounting";
import { can } from "@/lib/crm";

export const generateMetadata = translatedTitle("Account");

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("accounting.view");
  const { id } = await params;
  const { data, meta } = await crmApi<ChartOfAccounts>("/accounting/accounts");
  const account = data.find((item) => String(item.id) === id);
  if (!account) notFound();
  const type = meta.types.find((item) => item.key === account.type);
  return <>
    <div className="page-heading"><div><h1>{accountLabel(account)}</h1><p>{t(type?.label ?? "")}{account.detail_type ? ` · ${t(account.detail_type)}` : ""} · {t("Balance today {amount}", { amount: money(account.balance_cents ?? 0) })}</p></div>
      <div className="heading-actions"><Link href={`/admin/accounting/reports?report=general-ledger&account=${account.id}`} className={buttonClass()}>{t("See its history")}</Link></div></div>
    {can(user, "accounting.manage") ? <AccountForm account={account} accounts={data} types={meta.types} groups={meta.groups} />
        : <Panel className="lead-form"><p>{account.description ?? t("No description.")}</p></Panel>}
  </>;
}
