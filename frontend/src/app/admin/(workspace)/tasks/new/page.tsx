import Link from "@/platform/link";
import { TaskForm } from "@/components/delivery/forms";
import { Panel } from "@/components/ui";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { agreementHref, type Agreement } from "@/lib/agreements";
import { can, type StaffMember } from "@/lib/crm";
import type { Project } from "@/lib/delivery";
import type { SalesDocument } from "@/lib/sales";
import { mayRelate, type RelatedChoice } from "@/lib/task-list";

export const generateMetadata = translatedTitle("New task");
type Query = Record<"agreement" | "document" | "customer" | "lead" | "ticket" | "expense" | "project", string | undefined>;

/** ?project= puts the task on a project. Without one it is seen by its creator, its assignees and project managers. */
export default async function NewTask({ searchParams }: { searchParams: Promise<Partial<Query>> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const params = await searchParams;
  const load = <Row,>(path: string, id?: string) => /^\d{1,15}$/.test(id ?? "") ? crmApi<{ data: Row }>(`${path}/${id}`).then((result) => result.data).catch(() => null) : null;
  early(can(user, "projects.manage") && /^\d{1,15}$/.test(params.project ?? "") && `/projects/${Number(params.project)}/gantt`, !params.project && "/staff");
  const [project, saved] = await Promise.all([can(user, "projects.manage") ? load<Project>("/projects", params.project) : null, crmApi<{ data: { id: number; body: string }[] }>("/checklist-templates").then((result) => result.data).catch(() => [])]);
  if (project) {
    const { data: { milestones } } = await crmApi<{ data: { milestones: StaffMember[] } }>(`/projects/${project.id}/gantt`);
    return <><Link href={`/admin/projects/${project.id}?tab=tasks`} className="back-link">{t("Back to {title}", { title: project.name })}</Link>
      <div className="page-heading"><div><h1>{t("New task")}</h1><p>{t("Project: {name}", { name: project.name })}</p></div></div>
      <Panel className="lead-form"><TaskForm projectId={project.id} staff={project.members ?? []} milestones={milestones} saved={saved} uploads money /></Panel></>;
  }
  const [agreement, document, customer, lead, ticket, expense, staff] = await Promise.all([
    load<Agreement>("/agreements", params.agreement), load<SalesDocument>("/sales/documents", params.document), load<StaffMember>("/customers", params.customer), load<StaffMember>("/leads", params.lead),
    load<{ id: number; subject: string }>("/support/tickets", params.ticket), load<{ id: number; title: string }>("/expenses", params.expense), crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data),
  ]);
  const from: (RelatedChoice & { back: string }) | null = agreement ? { kind: agreement.kind, id: agreement.id, name: agreement.title, back: `${agreementHref(agreement)}?tab=tasks` }
    : document ? { kind: document.kind, id: document.id, name: document.number, back: `/admin/sales/${document.id}?tab=tasks` }
      : customer ? { kind: "customer", id: customer.id, name: customer.name, back: `/admin/customers/${customer.id}?tab=tasks` }
        : lead ? { kind: "lead", id: lead.id, name: lead.name, back: `/admin/leads/${lead.id}?tab=tasks` }
          : ticket ? { kind: "ticket", id: ticket.id, name: ticket.subject, back: `/admin/support/${ticket.id}` } : expense ? { kind: "expense", id: expense.id, name: expense.title, back: `/admin/expenses/${expense.id}` } : null;
  return <>
    {from ? <Link href={from.back} className="back-link">{t("Back to {title}", { title: from.name })}</Link> : <Link href="/admin/tasks" className="back-link">{t("Back to tasks")}</Link>}
    <div className="page-heading"><div><h1>{t("New task")}</h1><p>{t("You, the people you assign and project managers can see it.")}</p></div></div>
    <Panel className="lead-form"><TaskForm projectId={null} staff={staff} related={from} relatedKinds={mayRelate(user, true)} saved={saved} uploads /></Panel>
  </>;
}
