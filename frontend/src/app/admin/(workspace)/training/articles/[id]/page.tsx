import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { staffPaths, TrainingReader } from "@/components/training/views";
import { buttonClass } from "@/components/ui";
import { ApiError, crmApi, requireUser } from "@/lib/api";
import { idPattern, type TrainingArticle } from "@/lib/training";

export const metadata = { title: "Training article" };

export default async function TrainingArticlePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("staff");
  const { id } = await params;
  if (!idPattern.test(id)) notFound();
  const { data: article, can_manage: manage } = await crmApi<{ data: TrainingArticle; can_manage: boolean }>(`/training/articles/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    {manage && <div className="page-heading training-reader-actions"><span className="heading-actions">
      <Link href={`/admin/training/articles/${article.id}/edit`} className={buttonClass({ variant: "primary" })}><Pencil size={16} aria-hidden="true" />Edit</Link>
    </span></div>}
    <TrainingReader article={article} paths={staffPaths} home={{ href: "/admin/training", label: "Training" }} />
  </>;
}
