import type { Metadata } from "@/platform/types";
import { KbArticlePage, loadArticle } from "@/components/knowledge-base/pages";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = await loadArticle((await params).slug);
  return { title: article.subject, description: article.excerpt };
}

export default async function HelpArticle({ params }: { params: Promise<{ slug: string }> }) {
  return <KbArticlePage base="/knowledge-base" slug={(await params).slug} />;
}
