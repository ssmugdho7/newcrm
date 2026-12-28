import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Pencil, Plus } from "lucide-react";
import { BookAccess, staffPaths, TrainingArticleList } from "@/components/training/views";
import { buttonClass } from "@/components/ui";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { idPattern, type TrainingBookDetail } from "@/lib/training";

export const generateMetadata = translatedTitle("Training book");

export default async function TrainingBookPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { id } = await params;
  if (!idPattern.test(id)) notFound();
  const { data: book, can_manage: manage } = await crmApi<TrainingBookDetail>(`/training/books/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/training" className="back-link">{t("Back to training")}</Link>
    <div className="page-heading"><div><h1>{book.name}</h1>
      {book.description && <p>{book.description}</p>}
      {manage && <p className="kb-meta"><BookAccess book={book} />{book.members && book.members.length > 0 && <small className="muted">{t("Readers: {members}", { members: book.members.map((member) => member.name).join(", ") })}</small>}</p>}</div>
      {manage && <span className="heading-actions">
        <Link href={`/admin/training/books/${book.id}/edit`} className={buttonClass()}><Pencil size={16} aria-hidden="true" />{t("Edit book")}</Link>
        <Link href={`/admin/training/articles/new?book=${book.id}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New article")}</Link>
      </span>}</div>
    <TrainingArticleList articles={book.articles} paths={staffPaths} empty={manage ? t("No articles yet. Write the first one.") : t("No articles yet.")} />
  </>;
}
