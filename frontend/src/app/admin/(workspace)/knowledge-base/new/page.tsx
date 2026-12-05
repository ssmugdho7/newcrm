import Link from "next/link";
import { ArticleForm } from "@/components/knowledge-base/article-form";
import { crmApi, requirePermission } from "@/lib/api";
import type { KbList } from "@/lib/knowledge-base";

export const metadata = { title: "New article" };

export default async function NewArticle({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  await requirePermission("knowledge_base.manage");
  const { group } = await searchParams;
  const { groups } = await crmApi<KbList>("/knowledge-base");
  return <>
    <Link href="/admin/knowledge-base" className="back-link">Back to the knowledge base</Link>
    <div className="page-heading"><div><h1>New article</h1><p>Public articles appear in the help center and the customer portal as soon as you save.</p></div></div>
    {groups.length ? <ArticleForm groups={groups} defaultGroup={group && /^\d{1,15}$/.test(group) ? Number(group) : undefined} />
      : <p className="notice info">Add a group first on the <Link href="/admin/knowledge-base/groups">Groups</Link> page.</p>}
  </>;
}
