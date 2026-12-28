import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { TrainingArticleForm } from "@/components/training/article-form";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { idPattern, type TrainingArticle, type TrainingIndex } from "@/lib/training";

export const generateMetadata = translatedTitle("Edit training article");

export default async function EditTrainingArticle({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("training.manage");
  const { id } = await params;
  if (!idPattern.test(id)) notFound();
  const [{ data: article }, { data: books }] = await Promise.all([
    crmApi<{ data: TrainingArticle }>(`/training/articles/${id}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    }),
    crmApi<TrainingIndex>("/training"),
  ]);
  return <>
    <Link href={`/admin/training/articles/${article.id}`} className="back-link">{t("Back to the article")}</Link>
    <div className="page-heading"><div><h1>{t("Edit article")}</h1></div></div>
    <TrainingArticleForm article={article} books={books} />
  </>;
}
