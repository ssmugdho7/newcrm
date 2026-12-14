import type { Metadata } from "next";
import { KbArticlePage, loadArticle } from "@/components/knowledge-base/pages";
import { getT } from "@/lib/api";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = await loadArticle((await params).slug);
  return { title: article.subject, description: article.excerpt };
}

export default async function HelpArticle({ params }: { params: Promise<{ slug: string }> }) {
  return <KbArticlePage base="/portal/help" slug={(await params).slug} t={await getT()} />;
}
