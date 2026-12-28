import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ReconcileForm } from "@/components/accounting/reconcile-form";
import { DeleteDialog } from "@/components/delete-dialog";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { undoReconciliation } from "@/lib/accounting-extras-actions";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, money, sourceLabels, type Reconciliation } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Reconciliation");

export default async function ReconciliationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const t = await getT();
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
  const undo = manage && reconciliation.can_undo && <div className="form-actions"><DeleteDialog label={finished ? t("Undo reconciliation") : t("Discard reconciliation")} submitLabel={finished ? t("Undo") : t("Discard")}
    title={finished ? t("Undo this reconciliation?") : t("Discard this reconciliation?")} description={t("Every line it ticked becomes uncleared again, so you can reconcile the statement afresh.")} action={undoReconciliation.bind(null, reconciliation.id)} quiet /></div>;
  return <>
    <div className="page-heading"><div><h1>{accountLabel(reconciliation.account)}</h1><p>{t("Statement ending {date}", { date: formatDay(reconciliation.statement_date, undefined, t.locale) })} · {finished ? reconciliation.finished_by ? t("Finished by {finished_by}", { finished_by: reconciliation.finished_by }) : t("Finished") : t("In progress")}</p></div>
      <div className="heading-actions"><Link href="/admin/accounting/reconcile" className={buttonClass()}>{t("All reconciliations")}</Link></div></div>
    {saved === "finished" && <p className="notice success" role="status">{t("Reconciled. The books match the statement.")}</p>}
    {!finished && manage ? <><ReconcileForm reconciliation={reconciliation} />{undo}</> : <>
      {reconciliation.changed && <p className="notice error" role="alert">{t("Something this reconciliation cleared has changed since it was finished: a record was edited, voided or moved to Trash. The cleared balance is now {amount} against a statement of {amount2}. Undo it and reconcile again, or put the record back.", { amount: money(reconciliation.cleared_balance_cents), amount2: money(reconciliation.statement_balance_cents) })}</p>}
      <Panel>
        <dl className="reconcile-totals">
          <div><dt>{t("Opening balance")}</dt><dd>{money(reconciliation.opening_balance_cents)}</dd></div>
          <div><dt>{t("Statement ending balance")}</dt><dd>{money(reconciliation.statement_balance_cents)}</dd></div>
          <div><dt>{t("Cleared balance")}</dt><dd>{money(reconciliation.cleared_balance_cents)}</dd></div>
        </dl>
        <DataTable label={finished ? t("Cleared lines") : t("Lines")}><thead><tr><th>{t("Date")}</th><th>{t("Entry")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
          <tbody>{reconciliation.lines.map((line) => <tr key={line.id}>
            <td>{formatDay(line.date, undefined, t.locale)}</td>
            <th scope="row"><Link href={`/admin/accounting/journal/${line.entry_id}`}>{t(line.memo ?? line.description ?? sourceLabels[line.source_type])}</Link>
              <div><small>{t(sourceLabels[line.source_type])}{line.number ? ` · ${line.number}` : ""}{!finished && line.cleared ? ` · ${t("Ticked")}` : ""}</small></div></th>
            <td className="numeric">{money(line.amount_cents)}</td></tr>)}</tbody></DataTable>
        {undo}
      </Panel></>}
  </>;
}
