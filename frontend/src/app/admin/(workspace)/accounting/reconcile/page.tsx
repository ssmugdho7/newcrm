import Link from "next/link";
import { Scale } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { StartReconcileForm } from "@/components/accounting/start-reconcile-form";
import { DataTable, Panel } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { accountLabel, money, type ReconcileAccount, type ReconciliationSummary } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Reconcile" };
const notices: Record<string, string> = { undone: "Reconciliation undone. Its lines are uncleared again." };

export default async function Reconcile({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const user = await requirePermission("accounting.view");
  const { saved } = await searchParams;
  const { data, history } = await crmApi<{ data: ReconcileAccount[]; history: ReconciliationSummary[] }>("/accounting/reconciliations");
  const names = Object.fromEntries(data.map((account) => [account.id, accountLabel(account)]));
  return <>
    <div className="page-heading"><div><h1>Reconcile</h1><p>Match your bank, cash and card accounts to their statements, so you know the books agree with the bank.</p></div></div>
    <AccountingTabs current="/admin/accounting/reconcile" />
    {saved && notices[saved] && <p className="notice success" role="status">{notices[saved]}</p>}
    {data.length ? <Panel>
      <DataTable label="Accounts to reconcile"><thead><tr><th>Account</th><th>Last reconciled</th><th className="numeric">Balance in the books</th></tr></thead>
        <tbody>{data.map((account) => <tr key={account.id} className={account.active ? undefined : "muted-row"}>
          <th scope="row">{accountLabel(account)}{account.in_progress_id && <div><Link href={`/admin/accounting/reconcile/${account.in_progress_id}`}>Continue the one in progress</Link></div>}</th>
          <td>{account.last_reconciled ? <Link href={`/admin/accounting/reconcile/${account.last_reconciled.id}`}>{formatDay(account.last_reconciled.statement_date)} · {money(account.last_reconciled.statement_balance_cents)}</Link> : <span className="muted">Never</span>}</td>
          <td className="numeric">{money(account.balance_cents)}</td>
        </tr>)}</tbody></DataTable>
    </Panel> : <Panel><div className="empty-state"><Scale size={28} /><h3>No bank, cash or card accounts</h3><p>Add an account of the Bank, Cash or Credit card type to the chart of accounts to reconcile it.</p></div></Panel>}
    {can(user, "accounting.manage") && data.length > 0 && <Panel className="lead-form"><h2>Start a reconciliation</h2>
      <p className="muted">Have the statement in front of you. You&apos;ll tick off each deposit, payment and charge that appears on it.</p>
      <StartReconcileForm accounts={data} /></Panel>}
    {history.length > 0 && <section aria-labelledby="reconcile-history"><h2 id="reconcile-history">History</h2>
      <Panel><DataTable label="Past reconciliations"><thead><tr><th>Statement</th><th>Account</th><th>Status</th><th className="numeric">Ending balance</th></tr></thead>
        <tbody>{history.map((row) => <tr key={row.id}>
          <th scope="row"><Link href={`/admin/accounting/reconcile/${row.id}`}>{formatDay(row.statement_date)}</Link></th>
          <td>{names[row.account_id] ?? "Account"}</td>
          <td>{row.status === "finished" ? `Finished${row.finished_by ? ` by ${row.finished_by}` : ""}` : <span className="pill">In progress</span>}</td>
          <td className="numeric">{money(row.statement_balance_cents)}</td></tr>)}</tbody></DataTable></Panel></section>}
  </>;
}
