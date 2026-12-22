import Link from "next/link";
import { TaskForm } from "@/components/delivery/forms";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("New to-do");

/** A standalone task: no project, seen by its creator, its assignees and project managers. */
export default async function NewTask() {
  const t = await getT();
  await requireUser("staff");
  const staff = (await crmApi<{ data: StaffMember[] }>("/staff")).data;
  return <>
    <Link href="/admin/tasks" className="back-link">{t("Back to tasks")}</Link>
    <div className="page-heading"><div><h1>{t("New to-do")}</h1><p>{t("A task that isn't part of a project. You, the people you assign and project managers can see it.")}</p></div></div>
    <Panel className="lead-form"><TaskForm projectId={null} staff={staff} /></Panel>
  </>;
}
