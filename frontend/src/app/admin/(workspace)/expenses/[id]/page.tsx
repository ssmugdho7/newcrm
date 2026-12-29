import Link from "@/platform/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { ExpenseActions } from "@/components/finance/expense-actions";
import { ExpenseMarks } from "@/components/finance/expenses-table";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { RecordFiles } from "@/components/record-files";
import { openTasks, RecordTasks, type RecordTask } from "@/components/record-tasks";
import { Tabs, type Tab } from "@/components/tabs";
import { DataTable, Panel } from "@/components/ui";
import { crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import { repeatSummary, type DeliveryPage } from "@/lib/delivery";
import { readExpense } from "@/lib/expenses-server";
import { expenseMethods, type Expense } from "@/lib/finance";
import type { Reminder } from "@/lib/follow-up";
import { formatDay, taxLabel, usd } from "@/lib/sales";
import { requestTime } from "@/lib/work";

export const generateMetadata = translatedTitle("Expense");
const notices: Record<string, string> = { added: "Expense added.", updated: "Expense updated.", no_receipt: "The expense is saved, but a receipt didn't come through. Add it again below." };

/** One expense, with the legacy tabs: the ones it made by repeating, its tasks and its reminders. */
export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; tab?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const [{ id }, { saved, tab }] = await Promise.all([params, searchParams]);
  if (/^\d{1,15}$/.test(id)) early(`/tasks?expense=${Number(id)}&per_page=100`, `/reminders?subject_type=expense&subject_id=${Number(id)}`, "/staff");
  const expense = await readExpense(id);
  const editable = can(user, "sales.manage"), subject = { type: "expense" as const, id: expense.id };
  const [tasks, reminders, staff, copies] = await Promise.all([
    crmApi<DeliveryPage<RecordTask>>(`/tasks?expense=${expense.id}&per_page=100`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=expense&subject_id=${expense.id}`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    expense.repeats_made ? crmApi<{ data: Expense[] }>(`/expenses?parent=${expense.id}&per_page=100`).then((result) => result.data) : [],
  ]);
  const { repeat } = expense;
  const facts: [string, ReactNode][] = [
    [t("Category"), t(expense.category_name)], [t("Amount"), <strong key="amount">{usd(expense.amount_cents)}</strong>],
    ...(expense.taxes.length ? [[t("Tax in it"), `${usd(expense.tax_cents)} (${expense.taxes.map(taxLabel).join(", ")})`] as [string, ReactNode]] : []),
    [t("Date"), formatDay(expense.spent_on, undefined, t.locale)], [t("Vendor"), expense.vendor],
    [t("Payment method"), expense.payment_method && t(expenseMethods[expense.payment_method])], [t("Paid with"), expense.paid_from?.name], [t("Reference #"), expense.reference],
    [t("Customer"), expense.customer && (can(user, "customers.manage") ? <Link key="customer" href={`/admin/customers/${expense.customer.id}`}>{expense.customer.name}</Link> : expense.customer.name)],
    [t("Project"), expense.project && <Link key="project" href={`/admin/projects/${expense.project.id}`}>{expense.project.name}</Link>],
    [t("Invoice"), expense.invoice && <Link key="invoice" href={`/admin/sales/${expense.invoice.id}`}>{expense.invoice.number}</Link>],
    [t("Repeats"), repeat && [repeatSummary({ repeat_every: repeat.every, repeat_unit: repeat.unit, repeat_cycles: repeat.cycles, repeat_count: repeat.made }, t), repeat.next_on ? t("next on {date}", { date: formatDay(repeat.next_on, undefined, t.locale) }) : t("finished"), repeat.invoice && t("starts an invoice each time")].filter(Boolean).join(", ")],
    [t("Made by"), expense.parent && <Link key="parent" href={`/admin/expenses/${expense.parent.id}`}>{t("the repeating expense “{name}”", { name: expense.parent.title })}</Link>],
    [t("Recorded by"), expense.recorded_by],
  ];
  const tabs: Tab[] = [
    ...(copies.length ? [{ id: "copies", label: t("Repeated expenses"), count: expense.repeats_made, content: <Panel><DataTable label={t("Repeated expenses")} className="rows-on-phone"><thead><tr><th scope="col">{t("Expense")}</th><th scope="col">{t("Date")}</th><th scope="col">{t("Invoice")}</th><th scope="col" className="numeric">{t("Amount")}</th></tr></thead>
      <tbody>{copies.map((row) => <tr key={row.id}><th scope="row"><Link href={`/admin/expenses/${row.id}`}>{row.title}</Link></th><td data-label={t("Date")}>{formatDay(row.spent_on, undefined, t.locale)}</td><td data-label={t("Invoice")}>{row.invoice ? <Link href={`/admin/sales/${row.invoice.id}`}>{row.invoice.number}</Link> : <span className="muted">—</span>}</td><td data-label={t("Amount")} className="numeric">{usd(row.amount_cents)}</td></tr>)}</tbody></DataTable></Panel> }] : []),
    { id: "tasks", label: t("Tasks"), count: openTasks(tasks), content: <RecordTasks tasks={tasks} newHref={`/admin/tasks/new?expense=${expense.id}`} /> },
    { id: "reminders", label: t("Reminders"), count: reminders.filter(({ done }) => !done).length, content: <RemindersPanel subject={subject} reminders={reminders} staff={staff} viewerId={user.id} now={requestTime()} /> },
  ];
  return <>
    <Link href="/admin/expenses" className="back-link no-print"><ArrowLeft size={16} /> {t("Back to expenses")}</Link>
    <div className="page-heading contract-heading"><div><p className="eyebrow">{t("Expense")} #{expense.id}</p><h1>{expense.title}</h1><ExpenseMarks expense={expense} /></div><ExpenseActions expense={expense} editable={editable} /></div>
    {saved && notices[saved] && <p className={`notice ${saved === "no_receipt" ? "error" : "success"} no-print`} role="status">{t(notices[saved])}</p>}
    <div className="expense-layout">
      <Panel className="record-facts"><div className="panel-heading"><h2>{t("Expense details")}</h2></div>
        <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || <span className="muted">—</span>}</dd></div>)}</dl>
        {expense.notes && <><h3>{t("Notes")}</h3><p className="delivery-text">{expense.notes}</p></>}</Panel>
      <RecordFiles type="expense" id={expense.id} shareable={Boolean(expense.customer)} editable={editable} />
    </div>
    <CustomFields type="expense" id={expense.id} />
    <div className="document-tabs no-print"><Tabs label={t("More about this expense")} tabs={tabs} start={tab} /></div>
  </>;
}
