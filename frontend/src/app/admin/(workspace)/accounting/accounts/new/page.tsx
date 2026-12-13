import { AccountForm } from "@/components/accounting/account-form";
import { crmApi, requirePermission } from "@/lib/api";
import type { ChartOfAccounts } from "@/lib/accounting";

export const metadata = { title: "Add account" };

export default async function NewAccount() {
  await requirePermission("accounting.manage");
  const { data, meta } = await crmApi<ChartOfAccounts>("/accounting/accounts");
  return <>
    <div className="page-heading"><div><h1>Add account</h1><p>Pick the type first: it decides where the account shows up in reports.</p></div></div>
    <AccountForm accounts={data} types={meta.types} groups={meta.groups} />
  </>;
}
