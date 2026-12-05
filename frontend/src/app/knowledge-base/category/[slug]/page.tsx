import { KbCategoryPage } from "@/components/knowledge-base/pages";

export const metadata = { title: "Help center" };

export default async function HelpCategory({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> }) {
  return <KbCategoryPage base="/knowledge-base" slug={(await params).slug} searchParams={searchParams} />;
}
