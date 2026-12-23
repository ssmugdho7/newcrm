import Link from "next/link";
import { TaskForm } from "@/components/delivery/forms";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { agreementHref, type Agreement } from "@/lib/agreements";
import type { StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("New to-do");

/** A standalone task: no project, seen by its creator, its assignees and project managers. */
export default async function NewTask({ searchParams }: { searchParams: Promise<{ agreement?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { agreement: raw } = await searchParams;
  const agreement = /^\d{1,15}$/.test(raw ?? "") ? await crmApi<{ data: Agreement }>(`/agreements/${raw}`).then((result) => result.data).catch(() => null) : null;
  const staff = (await crmApi<{ data: StaffMember[] }>("/staff")).data;
  return <>
    {agreement ? <Link href={`${agreementHref(agreement)}?tab=tasks`} className="back-link">{t("Back to {title}", { title: agreement.title })}</Link> : <Link href="/admin/tasks" className="back-link">{t("Back to tasks")}</Link>}
    <div className="page-heading"><div><h1>{t("New to-do")}</h1><p>{t("A task that isn't part of a project. You, the people you assign and project managers can see it.")}</p></div></div>
    <Panel className="lead-form"><TaskForm projectId={null} staff={staff} agreement={agreement?.id} /></Panel>
  </>;
}
