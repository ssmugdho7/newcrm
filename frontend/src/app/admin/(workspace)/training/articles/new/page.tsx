import Link from "@/platform/link";
import { TrainingArticleForm } from "@/components/training/article-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { TrainingIndex } from "@/lib/training";

export const generateMetadata = translatedTitle("New training article");

export default async function NewTrainingArticle({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  const t = await getT();
  await requirePermission("training.manage");
  const { book } = await searchParams;
  const { data: books } = await crmApi<TrainingIndex>("/training");
  const defaultBook = typeof book === "string" && /^\d{1,15}$/.test(book) ? Number(book) : undefined;
  return <>
    <Link href={defaultBook ? `/admin/training/books/${defaultBook}` : "/admin/training"} className="back-link">{t("Back")}</Link>
    <div className="page-heading"><div><h1>{t("New article")}</h1><p>{t("Readers see it in its book once it is published.")}</p></div></div>
    {books.length ? <TrainingArticleForm books={books} defaultBook={defaultBook} />
      : <p className="notice">{t("Add a book first.")} <Link href="/admin/training/books/new">{t("New book")}</Link></p>}
  </>;
}
