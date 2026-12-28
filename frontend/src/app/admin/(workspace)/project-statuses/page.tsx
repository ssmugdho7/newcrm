import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { ProjectStatusList } from "@/components/projects/status-list";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { ProjectStatusOption } from "@/lib/project-list";

export const generateMetadata = translatedTitle("Project statuses");

export default async function ProjectStatusesPage() {
  const t = await getT();
  await requireAdmin();
  const { data } = await crmApi<{ data: ProjectStatusOption[] }>("/project-statuses");
  return <>
    <Link className="back-link" href="/admin/projects"><ArrowLeft size={16} /> {t("Back to projects")}</Link>
    <div className="page-heading"><div><h1>{t("Project statuses")}</h1>
      <p>{t("The steps your projects go through. What a status stands for decides whether its projects count as open, finished or cancelled, and what customers see.")}</p></div></div>
    <Panel className="profile-card" aria-labelledby="statuses-heading"><h2 id="statuses-heading">{t("Statuses")}</h2><ProjectStatusList key={data.map(({ id }) => id).join()} statuses={data} /></Panel>
  </>;
}
