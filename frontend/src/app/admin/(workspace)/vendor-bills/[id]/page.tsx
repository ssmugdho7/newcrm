import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { BillControls, BillForm, BillPayments } from "@/components/purchasing/vendor-bill-forms";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { billStateLabels, billTone, type BillOptions, type VendorBill } from "@/lib/vendor-bills";

export const generateMetadata = translatedTitle("Vendor bill");

export default async function VendorBillPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  early(can(user, "purchasing.manage") && "/vendor-bills/options");
  const { data } = await crmApi<{ data: VendorBill }>(`/vendor-bills/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const options = editable ? (await crmApi<{ data: BillOptions }>("/vendor-bills/options")).data : null;
  const canEdit = options && data.state !== "void" && data.paid_cents === 0 && !data.expense;
  return <>
    <Link href="/admin/vendor-bills" className="back-link">{t("Back to vendor bills")}</Link>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{data.number ? t("Vendor bill {number}", { number: data.number }) : t("Vendor bill")}</p><h1>{data.title}</h1>
      <p>{data.vendor && <Link href={`/admin/vendors/${data.vendor.id}`}>{data.vendor.name}</Link>}{data.project && <> · <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link></>}
        {data.order && <> · <Link href={`/admin/purchase-orders/${data.order.id}`}>{t("Order {number}", { number: data.order.number })}</Link></>}</p>
      <span className={`pill ${billTone[data.state]}`}>{t(billStateLabels[data.state])}</span>{data.overdue && <small className="field-error"> {t("Overdue")}</small>}</div></div>
    <dl className="sales-facts">
      <div><dt>{t("Amount")}</dt><dd>{usd(data.amount_cents)}</dd></div>
      <div><dt>{t("Paid")}</dt><dd>{usd(data.paid_cents)}</dd></div>
      <div><dt>{t("Balance")}</dt><dd>{usd(data.balance_cents)}</dd></div>
      <div><dt>{t("Billed")}</dt><dd>{formatDay(data.billed_on, undefined, t.locale)}</dd></div>
      {data.due_on && <div><dt>{t("Due")}</dt><dd>{formatDay(data.due_on, undefined, t.locale)}</dd></div>}
    </dl>
    {editable && <BillControls key={data.revision} bill={data} canRecordExpense={can(user, "sales.manage")} />}
    {data.order?.booked && !data.expense && <p className="field-hint">{t("Its purchase order is already recorded as an expense, so this bill isn't booked again.")}</p>}
    <BillPayments key={`p${data.revision}`} bill={data} editable={editable && data.state !== "void"} methods={options?.methods ?? []} />
    {canEdit ? <><h2>{t("Bill details")}</h2><BillForm key={data.revision} bill={data} options={options} /></> : <Panel>
      {data.notes ? <p className="preserve-lines">{data.notes}</p> : <p className="muted">{t("No notes.")}</p>}
      {data.created_by && <p className="field-hint">{editable && data.state !== "void" ? t("Entered by {created_by}. Remove its payments and expense to edit it.", { created_by: data.created_by }) : t("Entered by {created_by}.", { created_by: data.created_by })}</p>}
    </Panel>}
  </>;
}
