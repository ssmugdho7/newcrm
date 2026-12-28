import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArticleForm } from "@/components/knowledge-base/article-form";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { KbArticle, KbList } from "@/lib/knowledge-base";

export const generateMetadata = translatedTitle("Edit article");

export default async function EditArticle({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("knowledge_base.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [{ data: article }, { groups }] = await Promise.all([
    crmApi<{ data: KbArticle }>(`/knowledge-base/articles/${id}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    }),
    crmApi<KbList>("/knowledge-base"),
  ]);
  return <>
    <Link href={`/admin/knowledge-base/${article.id}`} className="back-link">{t("Back to the article")}</Link>
    <div className="page-heading"><div><h1>{t("Edit article")}</h1><p>{t("The link stays the same when you change the title, so saved links keep working.")}</p></div></div>
    <ArticleForm article={article} groups={groups} />
  </>;
}
