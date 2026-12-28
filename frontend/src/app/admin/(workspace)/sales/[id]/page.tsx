import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Lock, Mail } from "lucide-react";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { RecordHistory } from "@/components/history/record-history";
import { RecordFiles } from "@/components/record-files";
import { openTasks, RecordTasks, type RecordTask } from "@/components/record-tasks";
import { ApplyCreditPanel } from "@/components/sales/apply-credit";
import { DocumentActions } from "@/components/sales/document-actions";
import { OfficeDetails } from "@/components/sales/office-details";
import { PaymentsPanel } from "@/components/sales/payments";
import { SalesDetail, SalesFacts, StatusPills } from "@/components/sales/sales-view";
import { Tabs, type Tab } from "@/components/tabs";
import { RecordTags } from "@/components/tags/record-tags";
import { Panel } from "@/components/ui";
import { CustomerViews } from "@/components/views/customer-views";
import { ApiError, crmApi, getT, requirePermission } from "@/lib/api";
import { can, formatDate, type Page, type StaffMember } from "@/lib/crm";
import type { RecordNote, Reminder } from "@/lib/follow-up";
import { formatDay, salesBase, salesLabels, type SalesDocument, type SalesOptions } from "@/lib/sales";
import { requestTime } from "@/lib/work";

const notices: Record<string, string> = { stopped: "This invoice won't repeat any more.", changes: "Changes saved." };

export default async function SalesDocumentDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; history?: string; tab?: string; send?: string; pay?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const [{ id }, { saved, history, tab, send, pay }] = await Promise.all([params, searchParams]);
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: SalesDocument }>(`/sales/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const about = `subject_type=sales_document&subject_id=${data.id}`;
  const [options, files, tasks, notes, reminders, staff, invoices] = await Promise.all([
    editable ? crmApi<{ data: SalesOptions }>(`/sales/options?kind=${data.kind}${data.customer ? `&customer=${data.customer.id}` : ""}`).then((result) => result.data) : null,
    crmApi<{ data: unknown[] }>(`/records/sales-document/${data.id}/files`).then((result) => result.data.length),
    crmApi<{ data: RecordTask[] }>(`/sales/documents/${data.id}/tasks`).then((result) => result.data),
    crmApi<{ data: RecordNote[] }>(`/record-notes?${about}`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?${about}`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    editable && data.kind === "credit_note" && data.status === "published" && data.customer ? crmApi<Page<SalesDocument>>(`/sales/documents?kind=invoice&payment=due&customer=${data.customer.id}`).then((result) => result.data) : null,
  ]);
  const now = requestTime();
  const back = { estimate: t("Back to estimates"), invoice: t("Back to invoices"), credit_note: t("Back to credit notes") };
  const tabs: Tab[] = [
    { id: "details", label: t("Details"), content: <>{options ? <OfficeDetails document={data} options={options} /> : data.admin_note && <Panel className="work-panel no-print"><h2>{t("Admin note")}</h2><p className="sales-notes">{data.admin_note}</p></Panel>}
      <CustomFields type={data.kind} id={data.id} /><RecordTags type={data.kind} id={data.id} /></> },
    { id: "attachments", label: t("Attachments"), count: files, content: <RecordFiles type="sales-document" id={data.id} shareable editable={editable} /> },
    { id: "tasks", label: t("Tasks"), count: openTasks(tasks), content: <RecordTasks tasks={tasks} newHref={`/admin/tasks/new?document=${data.id}`} /> },
    { id: "notes", label: t("Notes"), count: notes.length, content: <NotesPanel subject={{ type: "sales_document", id: data.id }} notes={notes} now={now} /> },
    { id: "reminders", label: t("Reminders"), count: reminders.filter(({ done }) => !done).length, content: <RemindersPanel subject={{ type: "sales_document", id: data.id }} reminders={reminders} staff={staff} viewerId={user.id} now={now} /> },
    { id: "activity", label: t("Emails and history"), content: <><Panel className="work-panel contract-activity no-print"><header className="work-heading"><Mail size={17} aria-hidden="true" /><h2>{t("Emails and views")}</h2></header>
      <dl><div><dt>{t("Last emailed")}</dt><dd>{data.last_emailed_at ? formatDate(data.last_emailed_at, t.locale) : t("Never")}</dd></div>
        {data.next_recurs_on && <div><dt>{t("Next repeat")}</dt><dd>{formatDay(data.next_recurs_on, undefined, t.locale)}</dd></div>}</dl></Panel>
      <RecordHistory type={data.kind} id={data.id} page={history} href={`/admin/sales/${data.id}`} /></> },
  ];
  return <>
    <Link href={salesBase[data.kind]} className="back-link no-print">{back[data.kind]}</Link>
    <div className="page-heading sales-heading contract-heading">
      <div><p className="eyebrow">{t(salesLabels[data.kind])} {data.number}</p><h1>{data.title}</h1>
        <p className="contract-meta"><StatusPills document={data} />{data.customer && <Link href={`/admin/customers/${data.customer.id}`}>{data.customer.name}</Link>}{data.reminders_paused && <span className="pill">{t("Reminders paused")}</span>}</p></div>
      <DocumentActions key={send} document={data} contacts={options?.contacts ?? []} editable={editable} admin={user.role === "admin"} canMakeProject={can(user, "projects.manage")} startSending={send === "1"} />
    </div>
    {saved && notices[saved] && <p className="notice success no-print" role="status">{t(notices[saved])}</p>}
    {(data.source || data.converted_invoice) && <p className="notice info no-print">
      {data.source && <>{data.source.kind === "estimate" ? t("Created from estimate") : t("Created from recurring invoice")} <Link href={`/admin/sales/${data.source.id}`}>{data.source.number}</Link>. </>}
      {data.converted_invoice && <>{t("Converted to invoice")} <Link href={`/admin/sales/${data.converted_invoice.id}`}>{data.converted_invoice.number}</Link>.</>}
    </p>}
    {data.answer === "accepted" && !data.converted_invoice && editable && <p className="notice info no-print"><Lock size={16} aria-hidden="true" /> {t("The customer accepted this estimate, so its lines can't change until the answer is taken back.")}</p>}
    {data.status !== "draft" && <CustomerViews type={data.kind} id={data.id} />}
    <SalesFacts document={data} />
    <SalesDetail document={data} />
    {data.kind === "invoice" && data.status === "published" && <PaymentsPanel key={pay} document={data} editable={editable} startOpen={pay === "1"} />}
    {invoices && <div className="no-print"><ApplyCreditPanel credit={data} invoices={invoices} /></div>}
    <div className="document-tabs no-print"><Tabs label={t("More about this document")} tabs={tabs} start={history ? "activity" : tab} /></div>
  </>;
}
