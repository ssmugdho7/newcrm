import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountForm } from "@/components/accounting/account-form";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { accountLabel, money, type ChartOfAccounts } from "@/lib/accounting";
import { can } from "@/lib/crm";

export const metadata = { title: "Account" };

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("accounting.view");
  const { id } = await params;
  const { data, meta } = await crmApi<ChartOfAccounts>("/accounting/accounts");
  const account = data.find((item) => String(item.id) === id);
  if (!account) notFound();
  const type = meta.types.find((item) => item.key === account.type);
  return <>
    <div className="page-heading"><div><h1>{accountLabel(account)}</h1><p>{type?.label}{account.detail_type ? ` · ${account.detail_type}` : ""} · Balance today {money(account.balance_cents ?? 0)}</p></div>
      <div className="heading-actions"><Link href={`/admin/accounting/reports?report=general-ledger&account=${account.id}`} className={buttonClass()}>See its history</Link></div></div>
    {can(user, "accounting.manage") ? <AccountForm account={account} accounts={data} types={meta.types} groups={meta.groups} />
        : <Panel className="lead-form"><p>{account.description ?? "No description."}</p></Panel>}
  </>;
}
