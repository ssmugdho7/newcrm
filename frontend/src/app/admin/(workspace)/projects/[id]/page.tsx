import { RecordTags } from "@/components/tags/record-tags";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { DeleteDialog } from "@/components/delete-dialog";
import { ProjectForm, TaskForm } from "@/components/delivery/forms";
import { DeliveryPanel, DeliveryPagination, Status, TaskTable } from "@/components/delivery/list";
import { ProjectMilestones } from "@/components/delivery/milestones";
import { ActivityTimeline, ProjectTimeSummary } from "@/components/delivery/project-activity";
import { requestTime, type Activity, type ProjectTime } from "@/lib/work";
import type { Milestone } from "@/lib/milestones";
import { Panel, buttonClass } from "@/components/ui";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import type { RecordNote, Reminder } from "@/lib/follow-up";
import { CalendarPlus, Pencil, Plus } from "lucide-react";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import { pageNumber, type DeliveryPage, type Project, type ChangeOrders, type ProjectPermits as Permits, type ProjectSchedule, type Task } from "@/lib/delivery";
import { ProjectChangeOrders } from "@/components/delivery/change-orders";
import { ProjectPermits } from "@/components/delivery/project-permits";
import { ProjectScheduleCard } from "@/components/delivery/project-scope";
import { OpenPanelLink } from "@/components/delivery/open-panel-link";
import { deleteDeliveryRecord } from "@/lib/delivery-actions";
import { RecordAgreements, RecordDocuments } from "@/components/agreements/record-agreements";
import { can, type StaffMember } from "@/lib/crm";
import { FieldPanel } from "@/components/field/field-panel";
import type { FieldRecords, ProjectFile } from "@/lib/field";
import { ProjectFiles } from "@/components/field/project-files";
import { ProjectVendors } from "@/components/purchasing/project-vendors";
import type { ProjectVendor } from "@/lib/purchasing";
import { intlLocale } from "@/lib/i18n";

export const generateMetadata = translatedTitle("Project details");
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; milestone_page?: string; activity?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const canManage = can(user, "projects.manage");
  const id = recordId((await params).id);
  const query = await searchParams;
  const page = pageNumber(query.page);
  const milestonePage = pageNumber(query.milestone_page);
  const href = `/admin/projects/${id}`;
  const project = await deliveryRecord<Project>(`/projects/${id}`);
  const activityLimit = Math.min(100, Math.max(15, Number(/^\d{1,3}$/.test(query.activity ?? "") ? query.activity : 15)));
  const [tasks, milestones, staff, activity, time, reminders, field, files, permits, changeOrders, schedule, notes] = await Promise.all([
    crmApi<DeliveryPage<Task>>(`/tasks?project_id=${id}&page=${page}`),
    crmApi<DeliveryPage<Milestone>>(`/projects/${id}/milestones?milestone_page=${milestonePage}`),
    canManage ? deliveryRecord<StaffMember[]>("/staff") : Promise.resolve([]),
    crmApi<{ data: Activity[]; meta: { total: number } }>(`/projects/${id}/activity?limit=${activityLimit}`),
    crmApi<{ data: ProjectTime }>(`/projects/${id}/time`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=project&subject_id=${id}`).then((result) => result.data),
    crmApi<{ data: FieldRecords }>(`/projects/${id}/field`).then((result) => result.data),
    crmApi<{ data: ProjectFile[] }>(`/projects/${id}/files`).then((result) => result.data),
    crmApi<Permits>(`/projects/${id}/permits`),
    crmApi<ChangeOrders>(`/projects/${id}/change-orders`),
    crmApi<{ data: ProjectSchedule }>(`/projects/${id}/scope`).then((result) => result.data),
    crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=project&subject_id=${id}`).then((result) => result.data),
  ]);
  const seesVendors = can(user, "purchasing.view");
  const managesVendors = can(user, "purchasing.manage");
  const [vendorLinks, vendorOptions] = await Promise.all([
    seesVendors ? crmApi<{ data: ProjectVendor[] }>(`/projects/${id}/vendors`).then((result) => result.data) : Promise.resolve([]),
    managesVendors ? crmApi<{ data: { vendors: { id: number; name: string }[] } }>("/vendor-contracts/options").then((result) => result.data.vendors) : Promise.resolve([]),
  ]);
  const now = requestTime();
  const moreActivity = activity.meta.total > activity.data.length && activityLimit < 100
    ? `${href}?${new URLSearchParams({ page: String(page), milestone_page: String(milestonePage), activity: String(activityLimit + 25) })}` : undefined;
  return <div className="delivery-stack"><Link href="/admin/projects" className="back-link">{t("Back to projects")}</Link>
    <div className="page-heading"><div><h1>{project.name}</h1><p>{project.customer_account.name} · <Status value={project.status} /></p></div>
      <div className="calendar-tools"><Link className={buttonClass()} href={`/admin/calendar/new?project=${id}`}><CalendarPlus size={16} aria-hidden="true" />{t("Book appointment")}</Link>
      {canManage && <><OpenPanelLink target="create-task" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Create task")}</OpenPanelLink>
        <OpenPanelLink target="edit-project" className={buttonClass()}><Pencil size={16} aria-hidden="true" />{t("Edit project")}</OpenPanelLink></>}
      {canManage && <DeleteDialog label={t("Delete project")} title={t("Move this project to Trash?")}
        description={t("The project, tasks and milestones will disappear from the active workspace. Restore the project to make its active items available again.")}
        action={deleteDeliveryRecord.bind(null, "projects", id)} />}</div></div>
    <DeliveryPanel><h2>{t("Summary")}</h2><p className="delivery-text">{project.summary}</p>
      <p>{t("Project team: {members}", { members: project.members?.map(({ name }) => name).join(", ") || "Unassigned" })}</p>
      <p>{project.client_visible ? t("Visible in customer portal") : t("Staff only")}</p>
      {project.starts_on && <p>{t("Starts {date}", { date: new Date(`${project.starts_on}T12:00:00`).toLocaleDateString(intlLocale(t.locale), { month: "long", day: "numeric", year: "numeric" }) })}</p>}
      {project.scope_of_work && <details><summary>{t("Scope of work")}</summary><p className="delivery-text">{project.scope_of_work}</p></details>}</DeliveryPanel>
    {(schedule.entries.length > 0 || canManage) && <ProjectScheduleCard project={id} schedule={schedule} editable={canManage} />}
    <Panel><div className="panel-heading"><h2>{t("Project tasks")}</h2></div>
      <TaskTable tasks={tasks.data} /><DeliveryPagination result={tasks} href={href} query={{ milestone_page: String(milestonePage) }} /></Panel>
    <ProjectMilestones result={milestones} project={id} canManage={canManage} href={href} query={{ page: String(page) }} />
    {(permits.meta.permit_required || permits.data.length > 0 || canManage) && <ProjectPermits project={id} permits={permits} editable={canManage} />}
    <ProjectChangeOrders project={id} orders={changeOrders} editable={canManage} />
    <RecordAgreements kind="contract" of="project" id={id} customer={project.customer_account.id} viewer={user} />
    <RecordAgreements kind="proposal" of="project" id={id} customer={project.customer_account.id} viewer={user} />
    <RecordDocuments of="project" id={id} customer={project.customer_account.id} viewer={user} />
    <RecordTags type="project" id={id} />
    <CustomFields type="project" id={id} />
    <NotesPanel subject={{ type: "project", id }} notes={notes} now={now} />
    <FieldPanel area="staff" project={id} records={field} viewer={{ id: user.id, name: user.name, canManage }} />
    <ProjectFiles project={id} files={files} portalVisible={project.client_visible} />
    {seesVendors && <ProjectVendors project={id} links={vendorLinks} vendors={vendorOptions} editable={managesVendors} />}
    <div className="project-insights">
      <ActivityTimeline items={activity.data} now={now} moreHref={moreActivity} />
      <div className="insight-side">
        <ProjectTimeSummary time={time} />
        <RemindersPanel subject={{ type: "project", id }} reminders={reminders} staff={project.members ?? []} viewerId={user.id} now={now} />
      </div>
    </div>
    {canManage && <>
      <DeliveryPanel><details id="create-task"><summary>{t("Create task")}</summary><TaskForm projectId={id} staff={project.members ?? []} /></details></DeliveryPanel>
      <DeliveryPanel><details id="edit-project"><summary>{t("Edit project")}</summary><ProjectForm project={project} staff={staff} /></details></DeliveryPanel>
    </>}
  </div>;
}
