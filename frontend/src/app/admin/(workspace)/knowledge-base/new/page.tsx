import Link from "@/platform/link";
import { ArticleForm } from "@/components/knowledge-base/article-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { KbList } from "@/lib/knowledge-base";

export const generateMetadata = translatedTitle("New article");

export default async function NewArticle({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const t = await getT();
  await requirePermission("knowledge_base.manage");
  const { group } = await searchParams;
  const { groups } = await crmApi<KbList>("/knowledge-base");
  return <>
    <Link href="/admin/knowledge-base" className="back-link">{t("Back to the knowledge base")}</Link>
    <div className="page-heading"><div><h1>{t("New article")}</h1><p>{t("Public articles appear in the help center and the customer portal as soon as you save.")}</p></div></div>
    {groups.length ? <ArticleForm groups={groups} defaultGroup={group && /^\d{1,15}$/.test(group) ? Number(group) : undefined} />
      : <p className="notice info">{t("Add a group first on the")} <Link href="/admin/knowledge-base/groups">{t("Groups")}</Link> {t("page.")}</p>}
  </>;
}
