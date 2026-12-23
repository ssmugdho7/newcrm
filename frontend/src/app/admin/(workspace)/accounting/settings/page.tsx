import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { LedgerSettingsForm, RebuildPanel } from "@/components/accounting/ledger-settings-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { LedgerSettings } from "@/lib/accounting";
import { can } from "@/lib/crm";
import type { ExpenseCategory } from "@/lib/finance";

export const generateMetadata = translatedTitle("Accounting settings");

export default async function AccountingSettings() {
  const t = await getT();
  const user = await requirePermission("accounting.view");
  const [{ data }, { data: categories }] = await Promise.all([crmApi<{ data: LedgerSettings }>("/accounting/settings"), crmApi<{ data: ExpenseCategory[] }>("/expense-categories")]);
  const manage = can(user, "accounting.manage");
  return <>
    <div className="page-heading"><div><h1>{t("Accounting settings")}</h1><p>{t("How invoices, payments and expenses land in the books.")}</p></div></div>
    <AccountingTabs current="/admin/accounting/settings" />
    <LedgerSettingsForm settings={data} categories={categories} canManage={manage} />
    {manage && <RebuildPanel />}
  </>;
}
