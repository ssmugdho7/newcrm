import Link from "next/link";
import { GroupsPanel } from "@/components/knowledge-base/groups";
import { crmApi, requirePermission } from "@/lib/api";
import { can } from "@/lib/crm";
import type { KbList } from "@/lib/knowledge-base";

export const metadata = { title: "Knowledge base groups" };

export default async function KnowledgeBaseGroups() {
  const user = await requirePermission("knowledge_base.view");
  const { groups } = await crmApi<KbList>("/knowledge-base");
  return <>
    <Link href="/admin/knowledge-base" className="back-link">Back to the knowledge base</Link>
    <div className="page-heading"><div><h1>Groups</h1><p>Groups organize the help center. A hidden group hides all its articles from customers and visitors.</p></div></div>
    <GroupsPanel groups={groups} editable={can(user, "knowledge_base.manage")} />
  </>;
}
