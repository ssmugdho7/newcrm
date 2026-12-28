import Link from "@/platform/link";
import { ArrowLeft, FolderOpen, Pencil, Pin, ReceiptText } from "lucide-react";
import { AgreementsTab, AppointmentsTab, DocumentsTab, ExpensesTab, TicketsTab } from "@/components/customers/customer-tabs";
import { RecordNav, type RecordTab } from "@/components/customers/record-nav";
import { ProjectChangeOrders } from "@/components/delivery/change-orders";
import { ProjectMilestones } from "@/components/delivery/milestones";
import { ProjectPermits } from "@/components/delivery/project-permits";
import { FieldPanel } from "@/components/field/field-panel";
import { ProjectFiles } from "@/components/field/project-files";
import { ProjectGantt } from "@/components/projects/project-gantt";
import { ProjectMenu } from "@/components/projects/project-menu";
import { ActivityTab, OverviewTab, ProjectNotesTab, ProjectRemindersTab, ProjectTasksTab, TimesheetsTab, VendorsTab } from "@/components/projects/project-tabs";
import { ProjectStatusPill } from "@/components/projects/status-pill";
import { buttonClass, Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type User } from "@/lib/crm";
import type { ContactRow } from "@/lib/customer-list";
import { pageNumber, type ChangeOrders, type DeliveryPage, type Project, type ProjectPermits as Permits } from "@/lib/delivery";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import type { FieldRecords, ProjectFile } from "@/lib/field";
import type { Milestone } from "@/lib/milestones";
import type { ProjectGantt as GanttData, ProjectOverview, ProjectStatusOption } from "@/lib/project-list";
import { todayInNewYork, usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Project details");
const notices: Record<string, string> = { new: "Project created.", changes: "Project updated.", copy: "Project copied. Check the dates and the team." };

/** One project, with the pages of the legacy record at the side. Only the open one is read. */
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  const viewer = await requireUser("staff");
  const manage = can(viewer, "projects.manage"), sales = can(viewer, "sales.view");
  const id = recordId((await params).id);
  const query = await searchParams;
  const base = `/admin/projects/${id}`;
  const project = await deliveryRecord<Project>(`/projects/${id}`);
  const [overview, statuses, visit] = await Promise.all([
    crmApi<{ data: ProjectOverview }>(`/projects/${id}/overview`).then((result) => result.data),
    manage ? crmApi<{ data: ProjectStatusOption[] }>("/project-statuses").then((result) => result.data) : [],
    viewer.role === "admin" && project.client_visible ? crmApi<{ data: ContactRow[] }>(`/contacts?customer=${project.customer_account.id}&state=active&per_page=100`).then(({ data }) => (data.find(({ primary }) => primary) ?? data[0])?.id ?? null).catch(() => null) : null,
  ]);
  const { counts, money, progress } = overview;
  const tab = (name: string, label: string): RecordTab => ({ id: name, label, count: counts[name] });
  const groups: RecordTab[][] = [
    [tab("overview", t("Overview")), tab("tasks", t("Tasks")), tab("time", t("Timesheets")), tab("milestones", t("Milestones")), tab("timeline", t("Timeline"))],
    [tab("permits", t("Permits")), tab("changes", t("Change orders")), tab("files", t("Files and photos")), ...(can(viewer, "purchasing.view") ? [tab("vendors", t("Subcontractors"))] : [])],
    sales ? [tab("proposals", t("Proposals")), tab("estimates", t("Estimates")), tab("invoices", t("Invoices")), tab("expenses", t("Expenses")), tab("credit_notes", t("Credit notes")), tab("contracts", t("Contracts"))] : [],
    [tab("tickets", t("Support tickets")), tab("appointments", t("Appointments")), tab("reminders", t("Reminders")), tab("notes", t("Notes")), tab("activity", t("Activity"))],
  ];
  const open = groups.flat().find(({ id: name }) => name === query.tab)?.id ?? "overview";
  const shared = { project, viewer }, linked = { customer: project.customer_account, project, viewer, page: pageNumber(query.page) };
  const notice = query.saved && notices[query.saved];
  return <>
    <Link className="back-link no-print" href="/admin/projects"><ArrowLeft size={16} /> {t("Back to projects")}</Link>
    <header className="record-header">
      <span className="avatar record-avatar" aria-hidden="true"><FolderOpen size={24} /></span>
      <div className="record-name"><h1>{project.name}</h1>
        <p className="pill-row"><ProjectStatusPill status={project.project_status} phase={project.status} />{overview.days?.late && <span className="pill pill-lost">{t("Late")}</span>}{overview.pinned && <span className="pill"><Pin size={12} aria-hidden="true" />{t("Pinned")}</span>}</p>
        <p className="record-reach">{can(viewer, "customers.manage") ? <Link href={`/admin/customers/${project.customer_account.id}`}>{project.customer_account.name}</Link> : project.customer_account.name}</p></div>
      <div className="heading-actions no-print">
        {can(viewer, "sales.manage") && <Link href={`${base}/invoice`} className={buttonClass({ variant: "primary" })}><ReceiptText size={16} aria-hidden="true" />{t("Invoice project")}</Link>}
        {manage && <Link href={`${base}/edit`} className={buttonClass()}><Pencil size={16} aria-hidden="true" />{t("Edit project")}</Link>}
        <ProjectMenu project={{ id, name: project.name, customer: project.customer_account.id, status: project.project_status?.id ?? null, starts_on: project.starts_on ?? null, deadline_on: project.deadline_on, client_visible: project.client_visible }}
          statuses={statuses} pinned={overview.pinned} openTasks={progress.tasks - progress.done} manage={manage} visit={visit} /></div>
    </header>
    {notice && <p className="notice success" role="status">{t(notice)}</p>}
    {money && <dl className="contract-counters record-money">
      <div><dd>{money.value_cents === null ? "—" : usd(money.value_cents + money.approved_changes_cents)}</dd><dt className="ink-blue">{t("Contract value")}</dt></div>
      {money.invoiced_cents !== undefined && <><div><dd>{usd(money.invoiced_cents)}</dd><dt className="ink-gold">{t("Invoiced")}</dt></div><div><dd>{usd(money.paid_cents ?? 0)}</dd><dt className="ink-green">{t("Paid")}</dt></div>
        <div><dd>{usd(money.expenses?.total_cents ?? 0)}</dd><dt className="ink-red">{t("Expenses")}</dt></div></>}
    </dl>}
    <div className="record-shell">
      <RecordNav label={t("Project pages")} base={base} open={open} groups={groups} />
      <div className="record-sections">
        {open === "overview" && <OverviewTab {...shared} overview={overview} manage={manage} />}
        {open === "tasks" && <ProjectTasksTab {...shared} page={pageNumber(query.page)} status={query.status ?? ""} />}
        {open === "time" && <TimesheetsTab {...shared} />}
        {open === "milestones" && <ProjectMilestones result={await crmApi<DeliveryPage<Milestone>>(`/projects/${id}/milestones?milestone_page=${pageNumber(query.milestone_page)}`)} project={id} canManage={manage} href={base} query={{ tab: "milestones" }} />}
        {open === "timeline" && <Panel><div className="panel-heading"><h2>{t("Timeline")}</h2></div><div className="gantt-panel"><ProjectGantt data={await deliveryRecord<GanttData>(`/projects/${id}/gantt`)} today={todayInNewYork()} /></div></Panel>}
        {open === "permits" && <ProjectPermits project={id} permits={await crmApi<Permits>(`/projects/${id}/permits`)} editable={manage} />}
        {open === "changes" && <ProjectChangeOrders project={id} orders={await crmApi<ChangeOrders>(`/projects/${id}/change-orders`)} editable={manage} />}
        {open === "files" && <FilesTab project={project} viewer={viewer} manage={manage} />}
        {open === "vendors" && <VendorsTab {...shared} />}
        {open === "invoices" && <DocumentsTab {...linked} kind="invoice" tab="invoices" />}
        {open === "estimates" && <DocumentsTab {...linked} kind="estimate" tab="estimates" />}
        {open === "credit_notes" && <DocumentsTab {...linked} kind="credit_note" tab="credit_notes" />}
        {open === "expenses" && <ExpensesTab {...linked} />}
        {open === "proposals" && <AgreementsTab {...linked} kind="proposal" tab="proposals" />}
        {open === "contracts" && <AgreementsTab {...linked} kind="contract" tab="contracts" />}
        {open === "tickets" && <TicketsTab {...linked} />}
        {open === "appointments" && <AppointmentsTab {...linked} />}
        {open === "reminders" && <ProjectRemindersTab {...shared} />}
        {open === "notes" && <ProjectNotesTab {...shared} />}
        {open === "activity" && <ActivityTab {...shared} limit={Math.min(100, Math.max(25, Number(/^\d{1,3}$/.test(query.activity ?? "") ? query.activity : 25)))} />}
      </div>
    </div>
  </>;
}

async function FilesTab({ project, viewer, manage }: { project: Project; viewer: User; manage: boolean }) {
  const [field, files] = await Promise.all([
    crmApi<{ data: FieldRecords }>(`/projects/${project.id}/field`).then((result) => result.data),
    crmApi<{ data: ProjectFile[] }>(`/projects/${project.id}/files`).then((result) => result.data),
  ]);
  return <><ProjectFiles project={project.id} files={files} portalVisible={project.client_visible} />
    <FieldPanel area="staff" project={project.id} records={field} viewer={{ id: viewer.id, name: viewer.name, canManage: manage }} /></>;
}
