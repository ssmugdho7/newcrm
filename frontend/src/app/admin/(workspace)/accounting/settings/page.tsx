import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { LedgerSettingsForm, RebuildPanel } from "@/components/accounting/ledger-settings-form";
import { crmApi, requirePermission } from "@/lib/api";
import type { LedgerSettings } from "@/lib/accounting";
import { can } from "@/lib/crm";

export const metadata = { title: "Accounting settings" };

export default async function AccountingSettings() {
  const user = await requirePermission("accounting.view");
  const { data } = await crmApi<{ data: LedgerSettings }>("/accounting/settings");
  const manage = can(user, "accounting.manage");
  return <>
    <div className="page-heading"><div><h1>Accounting settings</h1><p>How invoices, payments and expenses land in the books.</p></div></div>
    <AccountingTabs current="/admin/accounting/settings" />
    <LedgerSettingsForm settings={data} canManage={manage} />
    {manage && <RebuildPanel />}
  </>;
}
