import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { BookGrid, staffPaths, TrainingArticleList } from "@/components/training/views";
import { buttonClass } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import type { TrainingIndex } from "@/lib/training";

export const metadata = { title: "Training" };

export default async function Training({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser("staff");
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const index = await crmApi<TrainingIndex>(`/training${search ? `?${new URLSearchParams({ q: search })}` : ""}`);
  return <>
    <div className="page-heading"><div><h1>Training</h1><p>Manuals and how-to guides for the team. {index.can_manage ? "You see every book and draft." : "You see the books shared with you."}</p></div>
      {index.can_manage && <span className="heading-actions">
        <Link href="/admin/training/books/new" className={buttonClass()}><Plus size={16} aria-hidden="true" />New book</Link>
        <Link href="/admin/training/articles/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />New article</Link>
      </span>}</div>
    <form action="/admin/training" className="kb-search" role="search">
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">Search training articles</span>
        <input name="q" type="search" defaultValue={search} placeholder="Search every article you can read…" maxLength={100} /></label>
      <button className={buttonClass({ variant: "primary" })}>Search</button>
    </form>
    {index.results && <>
      <p className="kb-result-count" role="status">{index.results.length} {index.results.length === 1 ? "article matches" : "articles match"} “{search}”.{index.results.length === 50 && " Showing the first 50."}</p>
      <TrainingArticleList articles={index.results} paths={staffPaths} showBook empty="Try other words, or browse the books below." />
      <h2 className="kb-section-title">Books</h2>
    </>}
    <BookGrid books={index.data} paths={staffPaths} empty={index.can_manage ? "Add the first book, then write its articles." : "Books shared with you will appear here."} />
  </>;
}
