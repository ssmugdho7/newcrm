import Link from "next/link";
import { notFound } from "next/navigation";
import { ReconcileForm } from "@/components/accounting/reconcile-form";
import { DeleteDialog } from "@/components/delete-dialog";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { undoReconciliation } from "@/lib/accounting-extras-actions";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { accountLabel, money, sourceLabels, type Reconciliation } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Reconciliation" };

export default async function ReconciliationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const user = await requirePermission("accounting.view");
  const { id } = await params;
  const { saved } = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  let reconciliation: Reconciliation;
  try {
    reconciliation = (await crmApi<{ data: Reconciliation }>(`/accounting/reconciliations/${id}`)).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const manage = can(user, "accounting.manage");
  const finished = reconciliation.status === "finished";
  const undo = manage && reconciliation.can_undo && <div className="form-actions"><DeleteDialog label={finished ? "Undo reconciliation" : "Discard reconciliation"} submitLabel={finished ? "Undo" : "Discard"}
    title={finished ? "Undo this reconciliation?" : "Discard this reconciliation?"} description="Every line it ticked becomes uncleared again, so you can reconcile the statement afresh." action={undoReconciliation.bind(null, reconciliation.id)} quiet /></div>;
  return <>
    <div className="page-heading"><div><h1>{accountLabel(reconciliation.account)}</h1><p>Statement ending {formatDay(reconciliation.statement_date)} · {finished ? `Finished${reconciliation.finished_by ? ` by ${reconciliation.finished_by}` : ""}` : "In progress"}</p></div>
      <div className="heading-actions"><Link href="/admin/accounting/reconcile" className={buttonClass()}>All reconciliations</Link></div></div>
    {saved === "finished" && <p className="notice success" role="status">Reconciled. The books match the statement.</p>}
    {!finished && manage ? <><ReconcileForm reconciliation={reconciliation} />{undo}</> : <>
      {reconciliation.changed && <p className="notice error" role="alert">Something this reconciliation cleared has changed since it was finished: a record was edited, voided or moved to Trash. The cleared balance is now {money(reconciliation.cleared_balance_cents)} against a statement of {money(reconciliation.statement_balance_cents)}. Undo it and reconcile again, or put the record back.</p>}
      <Panel>
        <dl className="reconcile-totals">
          <div><dt>Opening balance</dt><dd>{money(reconciliation.opening_balance_cents)}</dd></div>
          <div><dt>Statement ending balance</dt><dd>{money(reconciliation.statement_balance_cents)}</dd></div>
          <div><dt>Cleared balance</dt><dd>{money(reconciliation.cleared_balance_cents)}</dd></div>
        </dl>
        <DataTable label={finished ? "Cleared lines" : "Lines"}><thead><tr><th>Date</th><th>Entry</th><th className="numeric">Amount</th></tr></thead>
          <tbody>{reconciliation.lines.map((line) => <tr key={line.id}>
            <td>{formatDay(line.date)}</td>
            <th scope="row"><Link href={`/admin/accounting/journal/${line.entry_id}`}>{line.memo ?? line.description ?? sourceLabels[line.source_type]}</Link>
              <div><small>{sourceLabels[line.source_type]}{line.number ? ` · ${line.number}` : ""}{!finished && line.cleared ? " · Ticked" : ""}</small></div></th>
            <td className="numeric">{money(line.amount_cents)}</td></tr>)}</tbody></DataTable>
        {undo}
      </Panel></>}
  </>;
}
