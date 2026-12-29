import { Later } from "@/platform/later";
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
import { ApiError, crmApi, early, getT, requirePermission } from "@/lib/api";
import { can, formatDate, type Page, type StaffMember, type User } from "@/lib/crm";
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
  const about = `subject_type=sales_document&subject_id=${Number(id)}`;
  early(`/sales/documents/${id}`, `/records/sales-document/${Number(id)}/files`, `/sales/documents/${Number(id)}/tasks`, `/record-notes?${about}`, `/reminders?${about}`, "/staff", "/record-tags?record_type=sales");
  const { data } = await crmApi<{ data: SalesDocument }>(`/sales/documents/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const back = { estimate: t("Back to estimates"), invoice: t("Back to invoices"), credit_note: t("Back to credit notes") };
  return <>
    <Link href={salesBase[data.kind]} className="back-link no-print">{back[data.kind]}</Link>
    <div className="page-heading sales-heading contract-heading">
      <div><p className="eyebrow">{t(salesLabels[data.kind])} {data.number}</p><h1>{data.title}</h1>
        <p className="contract-meta"><StatusPills document={data} />{data.customer && <Link href={`/admin/customers/${data.customer.id}`}>{data.customer.name}</Link>}{data.reminders_paused && <span className="pill">{t("Reminders paused")}</span>}</p></div>
      <Later key={send} waiting={<div className="contract-actions no-print"><i className="waiting-chip" /><i className="waiting-chip" /></div>}><Actions document={data} viewer={user} sending={send === "1"} /></Later>
    </div>
    {saved && notices[saved] && <p className="notice success no-print" role="status">{t(notices[saved])}</p>}
    {(data.source || data.converted_invoice) && <p className="notice info no-print">
      {data.source && <>{data.source.kind === "estimate" ? t("Created from estimate") : t("Created from recurring invoice")} <Link href={`/admin/sales/${data.source.id}`}>{data.source.number}</Link>. </>}
      {data.converted_invoice && <>{t("Converted to invoice")} <Link href={`/admin/sales/${data.converted_invoice.id}`}>{data.converted_invoice.number}</Link>.</>}
    </p>}
    {data.answer === "accepted" && !data.converted_invoice && editable && <p className="notice info no-print"><Lock size={16} aria-hidden="true" /> {t("The customer accepted this estimate, so its lines can't change until the answer is taken back.")}</p>}
    {data.status !== "draft" && <Later waiting={<></>}><CustomerViews type={data.kind} id={data.id} /></Later>}
    <SalesFacts document={data} />
    <SalesDetail document={data} />
    {data.kind === "invoice" && data.status === "published" && <PaymentsPanel key={pay} document={data} editable={editable} startOpen={pay === "1"} />}
    {editable && data.kind === "credit_note" && data.status === "published" && data.customer && <Later rows={2}><ApplyCredit credit={data} customer={data.customer.id} /></Later>}
    <Later rows={5}><About document={data} viewer={user} history={history} tab={tab} /></Later>
  </>;
}

/** What can be chosen for this kind of document and customer. Only for those who may change it. */
const optionsFor = ({ kind, customer }: SalesDocument, viewer: User) => can(viewer, "sales.manage")
  ? crmApi<{ data: SalesOptions }>(`/sales/options?kind=${kind}${customer ? `&customer=${customer.id}` : ""}`).then((result) => result.data) : null;

async function Actions({ document, viewer, sending }: { document: SalesDocument; viewer: User; sending: boolean }) {
  return <DocumentActions document={document} contacts={(await optionsFor(document, viewer))?.contacts ?? []} editable={can(viewer, "sales.manage")} admin={viewer.role === "admin"} canMakeProject={can(viewer, "projects.manage")} startSending={sending} />;
}

async function ApplyCredit({ credit, customer }: { credit: SalesDocument; customer: number }) {
  const { data } = await crmApi<Page<SalesDocument>>(`/sales/documents?kind=invoice&payment=due&customer=${customer}`);
  return <div className="no-print"><ApplyCreditPanel credit={credit} invoices={data} /></div>;
}

/** The tabs under the document. */
async function About({ document: data, viewer: user, history, tab }: { document: SalesDocument; viewer: User; history?: string; tab?: string }) {
  const t = await getT();
  const editable = can(user, "sales.manage");
  const about = `subject_type=sales_document&subject_id=${data.id}`, record = `record_type=${data.kind}&record_id=${data.id}`;
  early(`/custom-field-values?${record}`, `/record-tags/record?${record}`, `/record-activity?${record}&page=1`);
  const [options, files, tasks, notes, reminders, staff] = await Promise.all([
    optionsFor(data, user),
    crmApi<{ data: unknown[] }>(`/records/sales-document/${data.id}/files`).then((result) => result.data.length),
    crmApi<{ data: RecordTask[] }>(`/sales/documents/${data.id}/tasks`).then((result) => result.data),
    crmApi<{ data: RecordNote[] }>(`/record-notes?${about}`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?${about}`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
  ]);
  const now = requestTime();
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
      <Later><RecordHistory type={data.kind} id={data.id} page={history} href={`/admin/sales/${data.id}`} /></Later></> },
  ];
  return <div className="document-tabs no-print"><Tabs label={t("More about this document")} tabs={tabs} start={history ? "activity" : tab} /></div>;
}
