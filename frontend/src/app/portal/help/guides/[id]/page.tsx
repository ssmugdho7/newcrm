import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { portalPaths, TrainingArticleList } from "@/components/training/views";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { idPattern, type TrainingBookDetail } from "@/lib/training";

export const generateMetadata = translatedTitle("Guide");

export default async function PortalGuideBook({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("customer");
  const t = await getT();
  const { id } = await params;
  if (!idPattern.test(id)) notFound();
  const { data: book } = await crmApi<TrainingBookDetail>(`/training/books/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <nav className="kb-breadcrumbs" aria-label={t("Breadcrumb")}><Link href="/portal/help">{t("Help center")}</Link></nav>
    <div className="page-heading"><div><h1>{book.name}</h1>{book.description && <p>{book.description}</p>}</div></div>
    <TrainingArticleList articles={book.articles} paths={portalPaths} empty={t("No guides here yet.")} />
  </>;
}
