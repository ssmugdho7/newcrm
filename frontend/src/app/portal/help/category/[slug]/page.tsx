import { KbCategoryPage } from "@/components/knowledge-base/pages";

export const metadata = { title: "Help" };

export default async function HelpCategory({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> }) {
  return <KbCategoryPage base="/portal/help" slug={(await params).slug} searchParams={searchParams} />;
}
