import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { BankChange, Outcome, UndoSort } from "@/components/accounting/bank-list";
import { BankSortForm } from "@/components/accounting/bank-sort-form";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { money } from "@/lib/accounting";
import { feedName, type BankDetail } from "@/lib/bank";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Bank transaction");

export default async function BankTransactionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  const user = await requirePermission("accounting.view");
  const t = await getT();
  const { id } = await params;
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  if (!/^\d{1,15}$/.test(id)) notFound();
  let detail: BankDetail;
  try {
    detail = await crmApi<BankDetail>(`/accounting/bank/transactions/${id}${q ? `?${new URLSearchParams({ q })}` : ""}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { data: row, meta } = detail;
  const manage = can(user, "accounting.manage");
  return <div className="bank-page">
    <div className="page-heading"><div><h1>{row.description}</h1>
      <p>{row.amount_cents > 0 ? t("{amount} in", { amount: money(Math.abs(row.amount_cents)) }) : t("{amount} out", { amount: money(Math.abs(row.amount_cents)) })} · {formatDay(row.date, undefined, t.locale)} · {feedName(row.feed)}{row.check_number ? ` · ${t("Check {number}", { number: row.check_number })}` : ""}</p></div>
      <div className="heading-actions"><Link href={`/admin/accounting/bank?feed=${row.feed.id}`} className={buttonClass()}>{t("All transactions")}</Link></div></div>
    {row.status === "review" ? <>
      {row.note && <p className="notice warning">{row.note}</p>}
      {manage ? <BankSortForm key={q} transaction={row} accounts={meta.accounts} searched={q !== ""} /> : <Panel className="lead-form"><p>{t("Waiting to be sorted by someone who keeps the books.")}</p></Panel>}
    </> : <Panel className="lead-form">
      <BankChange row={row} />
      <p><Outcome row={row} /></p>
      {row.note && <p>{row.note}</p>}
      {row.sorted_by && <p className="muted">{t("By {name}.", { name: row.sorted_by })}</p>}
      {manage && <UndoSort row={row} feedId={row.feed.id} />}
    </Panel>}
  </div>;
}
