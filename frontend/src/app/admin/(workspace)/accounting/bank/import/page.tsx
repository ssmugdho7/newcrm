import Link from "next/link";
import { BankImportForm } from "@/components/accounting/bank-import-form";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import type { BankOverview } from "@/lib/bank";

export const metadata = { title: "Upload a statement" };

export default async function ImportStatement({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  await requirePermission("accounting.manage");
  const { account } = await searchParams;
  const { meta } = await crmApi<BankOverview>("/accounting/bank");
  const accounts = meta.accounts.filter((item) => !item.connected);
  return <>
    <div className="page-heading"><div><h1>Upload a statement</h1><p>Bring in transactions from a file your bank or card lets you download.</p></div></div>
    <Panel className="lead-form">{accounts.length ? <BankImportForm accounts={accounts} account={account && /^\d{1,15}$/.test(account) ? account : ""} />
      : <div className="empty-state"><h3>Add a bank account first</h3><p>Your books need an account of the Bank or Credit card type for these transactions.</p>
        <Link href="/admin/accounting/accounts/new" className={buttonClass({ variant: "primary" })}>Add account</Link></div>}</Panel>
  </>;
}
