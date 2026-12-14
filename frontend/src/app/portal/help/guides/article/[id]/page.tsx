import { notFound } from "next/navigation";
import { portalPaths, TrainingReader } from "@/components/training/views";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { idPattern, type TrainingArticle } from "@/lib/training";

export const generateMetadata = translatedTitle("Guide");

export default async function PortalGuide({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("customer");
  const t = await getT();
  const { id } = await params;
  if (!idPattern.test(id)) notFound();
  const { data: article } = await crmApi<{ data: TrainingArticle }>(`/training/articles/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <TrainingReader article={article} paths={portalPaths} home={{ href: "/portal/help", label: t("Help center") }} t={t} />;
}
