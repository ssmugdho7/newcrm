import Link from "next/link";
import { TrainingArticleForm } from "@/components/training/article-form";
import { crmApi, requirePermission } from "@/lib/api";
import type { TrainingIndex } from "@/lib/training";

export const metadata = { title: "New training article" };

export default async function NewTrainingArticle({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  await requirePermission("training.manage");
  const { book } = await searchParams;
  const { data: books } = await crmApi<TrainingIndex>("/training");
  const defaultBook = typeof book === "string" && /^\d{1,15}$/.test(book) ? Number(book) : undefined;
  return <>
    <Link href={defaultBook ? `/admin/training/books/${defaultBook}` : "/admin/training"} className="back-link">Back</Link>
    <div className="page-heading"><div><h1>New article</h1><p>Readers see it in its book once it is published.</p></div></div>
    {books.length ? <TrainingArticleForm books={books} defaultBook={defaultBook} />
      : <p className="notice">Add a book first. <Link href="/admin/training/books/new">New book</Link></p>}
  </>;
}
