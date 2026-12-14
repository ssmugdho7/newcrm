import { KbCategoryPage } from "@/components/knowledge-base/pages";
import { getT, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Help");

export default async function HelpCategory({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> }) {
  return <KbCategoryPage base="/portal/help" slug={(await params).slug} searchParams={searchParams} t={await getT()} />;
}
