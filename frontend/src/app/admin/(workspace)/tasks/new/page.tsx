import Link from "next/link";
import { TaskForm } from "@/components/delivery/forms";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { agreementHref, type Agreement } from "@/lib/agreements";
import { can, type StaffMember } from "@/lib/crm";
import type { Project } from "@/lib/delivery";
import type { SalesDocument } from "@/lib/sales";

export const generateMetadata = translatedTitle("New to-do");

/** ?project= puts the task on a project. Without one it is a standalone task, seen by its creator, its assignees and project managers. */
export default async function NewTask({ searchParams }: { searchParams: Promise<{ agreement?: string; document?: string; customer?: string; project?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const params = await searchParams;
  const load = <Row,>(path: string, id?: string) => /^\d{1,15}$/.test(id ?? "") ? crmApi<{ data: Row }>(`${path}/${id}`).then((result) => result.data).catch(() => null) : null;
  const project = can(user, "projects.manage") ? await load<Project>("/projects", params.project) : null;
  if (project) {
    const { data: { milestones } } = await crmApi<{ data: { milestones: StaffMember[] } }>(`/projects/${project.id}/gantt`);
    return <><Link href={`/admin/projects/${project.id}?tab=tasks`} className="back-link">{t("Back to {title}", { title: project.name })}</Link>
      <div className="page-heading"><div><h1>{t("New task")}</h1><p>{project.name}</p></div></div>
      <Panel className="lead-form"><TaskForm projectId={project.id} staff={project.members ?? []} milestones={milestones} money /></Panel></>;
  }
  const [agreement, document, customer] = await Promise.all([load<Agreement>("/agreements", params.agreement), load<SalesDocument>("/sales/documents", params.document), load<StaffMember>("/customers", params.customer)]);
  const back = agreement ? { title: agreement.title, href: `${agreementHref(agreement)}?tab=tasks` } : document ? { title: document.number, href: `/admin/sales/${document.id}?tab=tasks` } : customer ? { title: customer.name, href: `/admin/customers/${customer.id}?tab=tasks` } : null;
  const staff = (await crmApi<{ data: StaffMember[] }>("/staff")).data;
  return <>
    {back ? <Link href={back.href} className="back-link">{t("Back to {title}", { title: back.title })}</Link> : <Link href="/admin/tasks" className="back-link">{t("Back to tasks")}</Link>}
    <div className="page-heading"><div><h1>{t("New to-do")}</h1><p>{t("A task that isn't part of a project. You, the people you assign and project managers can see it.")}</p></div></div>
    <Panel className="lead-form"><TaskForm projectId={null} staff={staff} from={agreement ? { field: "agreement_id", id: agreement.id } : document ? { field: "sales_document_id", id: document.id } : customer ? { field: "customer_account_id", id: customer.id } : undefined} /></Panel>
  </>;
}
