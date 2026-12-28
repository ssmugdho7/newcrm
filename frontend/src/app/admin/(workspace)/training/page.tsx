import Link from "@/platform/link";
import { Plus, Search } from "lucide-react";
import { BookGrid, staffPaths, TrainingArticleList } from "@/components/training/views";
import { buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { TrainingIndex } from "@/lib/training";

export const generateMetadata = translatedTitle("Training");

export default async function Training({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const index = await crmApi<TrainingIndex>(`/training${search ? `?${new URLSearchParams({ q: search })}` : ""}`);
  return <>
    <div className="page-heading"><div><h1>{t("Training")}</h1><p>{index.can_manage ? t("Manuals and how-to guides for the team. You see every book and draft.") : t("Manuals and how-to guides for the team. You see the books shared with you.")}</p></div>
      {index.can_manage && <span className="heading-actions">
        <Link href="/admin/training/books/new" className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("New book")}</Link>
        <Link href="/admin/training/articles/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New article")}</Link>
      </span>}</div>
    <form action="/admin/training" className="kb-search" role="search">
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{t("Search training articles")}</span>
        <input name="q" type="search" defaultValue={search} placeholder={t("Search every article you can read…")} maxLength={100} /></label>
      <button className={buttonClass({ variant: "primary" })}>{t("Search")}</button>
    </form>
    {index.results && <>
      <p className="kb-result-count" role="status">{index.results.length} {index.results.length === 1 ? t("article matches") : t("articles match")} “{search}”.{index.results.length === 50 && ` ${t("Showing the first 50.")}`}</p>
      <TrainingArticleList articles={index.results} paths={staffPaths} showBook empty={t("Try other words, or browse the books below.")} />
      <h2 className="kb-section-title">{t("Books")}</h2>
    </>}
    <BookGrid books={index.data} paths={staffPaths} empty={index.can_manage ? t("Add the first book, then write its articles.") : t("Books shared with you will appear here.")} />
  </>;
}
