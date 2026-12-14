import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckForm } from "@/components/accounting/check-form";
import { DeleteDialog } from "@/components/delete-dialog";
import { PrintButton } from "@/components/print-button";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { voidCheck } from "@/lib/accounting-extras-actions";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { accountLabel, money, type CheckOptions, type LedgerCheck } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Check" };
const notices: Record<string, string> = { written: "Check written. Print it on check paper, or keep it as a record of a handwritten one.", updated: "Check saved.", voided: "Check voided. Its number stays on the list and it's out of the books." };
const dollars = (cents: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);

export default async function CheckPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; edit?: string }> }) {
  const user = await requirePermission("accounting.view");
  const { id } = await params;
  const { saved, edit } = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  let check: LedgerCheck, options: CheckOptions;
  try {
    ({ data: check, meta: options } = await crmApi<{ data: LedgerCheck; meta: CheckOptions }>(`/accounting/checks/${id}`));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const manage = can(user, "accounting.manage") && check.status === "issued" && !check.reconciled;
  if (manage && edit === "1") return <>
    <div className="page-heading"><div><h1>Edit check {check.check_number}</h1><p>{check.payee}</p></div></div>
    <CheckForm check={check} options={options} />
  </>;
  const isVoid = check.status === "void";
  return <div className="check-page">
    <div className="page-heading no-print"><div><h1>Check {check.check_number}</h1><p>{check.payee} · {formatDay(check.date)}{check.bank ? ` · ${accountLabel(check.bank)}` : ""}</p></div>
      <div className="heading-actions">
        {!isVoid && <PrintButton label="Print check" />}
        {check.entry_id && <Link href={`/admin/accounting/journal/${check.entry_id}`} className={buttonClass()}>Journal entry</Link>}
        {manage && <Link href={`/admin/accounting/checks/${check.id}?edit=1`} className={buttonClass({ variant: "primary" })}>Edit</Link>}</div></div>
    {saved && notices[saved] && <p className="notice success no-print" role="status">{notices[saved]}</p>}
    {isVoid && <p className="notice no-print" role="status">This check is void{check.voided_at ? ` since ${formatDay(check.voided_at.slice(0, 10))}` : ""}. It no longer counts in the books.</p>}
    {check.reconciled && <p className="notice no-print">This check cleared in a finished bank reconciliation, so it can&apos;t be changed or voided unless that reconciliation is undone.</p>}
    <section className={`check-print${isVoid ? " void" : ""}`} aria-label="Printable check">
      <div className="check-face">
        <div className="check-top"><span className="check-bank">{check.bank?.name}</span><span className="check-no">{check.check_number}</span></div>
        <div className="check-date"><span>Date</span><strong>{formatDay(check.date, { month: "2-digit", day: "2-digit", year: "numeric" })}</strong></div>
        <div className="check-payee"><span>Pay to the order of</span><strong>{check.payee}</strong><span className="check-figure">${dollars(check.amount_cents)}</span></div>
        <div className="check-words"><strong>{check.amount_words}</strong><span aria-hidden="true">{"*".repeat(12)}</span> Dollars</div>
        {check.payee_address && <address className="check-address">{check.payee}<br />{check.payee_address.split("\n").map((part, index) => <span key={index}>{part}<br /></span>)}</address>}
        <div className="check-memo"><span>Memo</span><strong>{check.memo ?? ""}</strong></div>
        {isVoid && <span className="check-void" aria-hidden="true">VOID</span>}
      </div>
      <div className="check-stub">
        <p><strong>{check.payee}</strong> · Check {check.check_number} · {formatDay(check.date)} · {money(check.amount_cents)}</p>
        <ul>{check.lines?.map((line, index) => <li key={index}>{line.account ? accountLabel(line.account) : "Account"}{line.description ? `: ${line.description}` : ""} <span>{money(line.amount_cents)}</span></li>)}</ul>
      </div>
    </section>
    <Panel className="no-print">
      <DataTable label="What the check pays for"><thead><tr><th>Account</th><th>Note</th><th className="numeric">Amount</th></tr></thead>
        <tbody>{check.lines?.map((line, index) => <tr key={index}>
          <th scope="row">{line.account ? <Link href={`/admin/accounting/accounts/${line.account.id}`}>{accountLabel(line.account)}</Link> : "Account"}</th>
          <td>{line.description ?? ""}</td><td className="numeric">{money(line.amount_cents)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td /><td className="numeric"><strong>{money(check.amount_cents)}</strong></td></tr></tfoot>
      </DataTable>
      {check.created_by && <p className="muted">Written by {check.created_by}.</p>}
      {manage && <div className="form-actions"><DeleteDialog label="Void check" title={`Void check ${check.check_number}?`} submitLabel="Void check"
        description="The check stays on the list as void, keeping its number, and its amount comes out of the books. This can't be undone." action={voidCheck.bind(null, check.id)} quiet /></div>}
    </Panel>
  </div>;
}
