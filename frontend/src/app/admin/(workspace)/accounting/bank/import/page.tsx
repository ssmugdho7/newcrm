import Link from "@/platform/link";
import { BankImportForm } from "@/components/accounting/bank-import-form";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { BankOverview } from "@/lib/bank";

export const generateMetadata = translatedTitle("Upload a statement");

export default async function ImportStatement({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  await requirePermission("accounting.manage");
  const t = await getT();
  const { account } = await searchParams;
  const { meta } = await crmApi<BankOverview>("/accounting/bank");
  const accounts = meta.accounts.filter((item) => !item.connected);
  return <>
    <div className="page-heading"><div><h1>{t("Upload a statement")}</h1><p>{t("Bring in transactions from a file your bank or card lets you download.")}</p></div></div>
    <Panel className="lead-form">{accounts.length ? <BankImportForm accounts={accounts} account={account && /^\d{1,15}$/.test(account) ? account : ""} />
      : <div className="empty-state"><h3>{t("Add a bank account first")}</h3><p>{t("Your books need an account of the Bank or Credit card type for these transactions.")}</p>
        <Link href="/admin/accounting/accounts/new" className={buttonClass({ variant: "primary" })}>{t("Add account")}</Link></div>}</Panel>
  </>;
}
