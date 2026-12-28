import Link from "@/platform/link";
import { GroupsPanel } from "@/components/knowledge-base/groups";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import type { KbList } from "@/lib/knowledge-base";

export const generateMetadata = translatedTitle("Knowledge base groups");

export default async function KnowledgeBaseGroups() {
  const t = await getT();
  const user = await requirePermission("knowledge_base.view");
  const { groups } = await crmApi<KbList>("/knowledge-base");
  return <>
    <Link href="/admin/knowledge-base" className="back-link">{t("Back to the knowledge base")}</Link>
    <div className="page-heading"><div><h1>{t("Groups")}</h1><p>{t("Groups organize the help center. A hidden group hides all its articles from customers and visitors.")}</p></div></div>
    <GroupsPanel groups={groups} editable={can(user, "knowledge_base.manage")} />
  </>;
}
