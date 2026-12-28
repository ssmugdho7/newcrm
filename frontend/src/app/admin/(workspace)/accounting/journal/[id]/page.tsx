import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { DeleteDialog } from "@/components/delete-dialog";
import { JournalForm } from "@/components/accounting/journal-form";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { deleteEntry } from "@/lib/accounting-actions";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, money, sourceLabels, type ChartOfAccounts, type LedgerEntry } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Journal entry");
const notices: Record<string, string> = { added: "Entry added.", updated: "Entry saved." };

export default async function EntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; edit?: string }> }) {
  const t = await getT();
  const user = await requirePermission("accounting.view");
  const { id } = await params;
  const { saved, edit } = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  let entry: LedgerEntry;
  try {
    entry = (await crmApi<{ data: LedgerEntry }>(`/accounting/entries/${id}`)).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const manage = can(user, "accounting.manage") && entry.manual;
  const title = entry.memo ?? `${t(sourceLabels[entry.source_type])}${entry.number ? ` ${entry.number}` : ""}`;
  if (manage && edit === "1") {
    const { data, meta } = await crmApi<ChartOfAccounts>("/accounting/accounts");
    return <>
      <div className="page-heading"><div><h1>{t("Edit {sourceLabels}", { sourceLabels: t(sourceLabels[entry.source_type]).toLowerCase() })}</h1><p>{title}</p></div></div>
      <JournalForm entry={entry} kind={entry.source_type === "transfer" ? "transfer" : "journal"} accounts={data} groups={meta.groups} />
    </>;
  }
  const recordHref = entry.link ? { sales: `/admin/sales/${entry.link.id}`, expense: `/admin/expenses/${entry.link.id}`, check: `/admin/accounting/checks/${entry.link.id}`, bank: `/admin/accounting/bank/${entry.link.id}` }[entry.link.kind] : null;
  return <>
    <div className="page-heading"><div><h1>{title}</h1><p>{t(sourceLabels[entry.source_type])}{entry.number ? ` · ${entry.number}` : ""} · {formatDay(entry.date, undefined, t.locale)}{entry.customer ? ` · ${entry.customer.name}` : ""}</p></div>
      <div className="heading-actions">
        {recordHref && <Link href={recordHref} className={buttonClass()}>{t("Open the {sourceLabels}", { sourceLabels: t(sourceLabels[entry.source_type]).toLowerCase() })}</Link>}
        {manage && <Link href={`/admin/accounting/journal/${entry.id}?edit=1`} className={buttonClass({ variant: "primary" })}>{t("Edit")}</Link>}</div></div>
    {saved && notices[saved] && <p className="notice success" role="status">{t(notices[saved])}</p>}
    <Panel>
      <DataTable label={t("Lines")}><thead><tr><th>{t("Account")}</th><th>{t("Note")}</th><th className="numeric">{t("Debit")}</th><th className="numeric">{t("Credit")}</th></tr></thead>
        <tbody>{entry.lines.map((line) => <tr key={line.id}>
          <th scope="row"><Link href={`/admin/accounting/accounts/${line.account.id}`}>{accountLabel(line.account)}</Link></th>
          <td>{line.description ?? ""}</td>
          <td className="numeric">{line.debit_cents ? money(line.debit_cents) : ""}</td>
          <td className="numeric">{line.credit_cents ? money(line.credit_cents) : ""}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">{t("Total")}</th><td /><td className="numeric"><strong>{money(entry.total_cents)}</strong></td><td className="numeric"><strong>{money(entry.total_cents)}</strong></td></tr></tfoot>
      </DataTable>
      {!entry.manual && <p className="muted">{entry.source_type === "bank" ? t("This entry comes from a bank transaction. Undo the transaction on Bank feeds to change it.") : t("This entry comes from the {sourceLabels}. It changes when that record changes, and goes away if the record is voided or moved to Trash.", { sourceLabels: t(sourceLabels[entry.source_type]).toLowerCase() })}</p>}
      {entry.created_by && <p className="muted">{t("Added by {created_by}.", { created_by: entry.created_by })}</p>}
      {manage && <div className="form-actions"><DeleteDialog label={t("Delete entry")} title={t("Delete this entry?")} description={t("Its lines come out of every account and report. This can't be undone.")} action={deleteEntry.bind(null, entry.id)} quiet /></div>}
    </Panel>
  </>;
}
