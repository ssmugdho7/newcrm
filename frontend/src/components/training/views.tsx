import Link from "next/link";
import { BookOpen, ChevronRight, GraduationCap, Lock, Users } from "lucide-react";
import { Panel } from "@/components/ui";
import { ArticleBody } from "@/components/knowledge-base/reader";
import { formatDay } from "@/lib/sales";
import type { TrainingArticle, TrainingBook } from "@/lib/training";
import type { T } from "@/lib/i18n";
import { useT } from "#use-t";

/** Where a book or article opens: the staff workspace and the portal use different paths. */
export type TrainingPaths = { book: (id: number) => string; article: (id: number) => string };

export const staffPaths: TrainingPaths = { book: (id) => `/admin/training/books/${id}`, article: (id) => `/admin/training/articles/${id}` };
export const portalPaths: TrainingPaths = { book: (id) => `/portal/help/guides/${id}`, article: (id) => `/portal/help/guides/article/${id}` };

const count = (n: number, t: T) => t(n === 1 ? "{count} article" : "{count} articles", { count: n });

/** Who can open a book, for the people who manage training. */
export function BookAccess({ book }: { book: TrainingBook }) {
  const t = useT();
  if (book.everyone === undefined) return null;
  return <span className="training-tags">
    {book.everyone ? <span className="pill"><Users size={13} aria-hidden="true" />{t("Everyone")}</span>
      : <span className="pill pill-draft"><Lock size={13} aria-hidden="true" />{!book.members_count ? t("Managers only") : book.members_count === 1 ? t("1 reader") : t("{members_count} readers", { members_count: book.members_count })}</span>}
    {book.customer_visible && <span className="pill pill-completed">{t("Customers")}</span>}
  </span>;
}

export function BookGrid({ books, paths, empty }: { books: TrainingBook[]; paths: TrainingPaths; empty: string }) {
  const t = useT();
  if (!books.length) return <Panel><div className="empty-state"><GraduationCap size={28} aria-hidden="true" /><h3>{t("No books yet")}</h3><p>{empty}</p></div></Panel>;
  return <ul className="kb-groups">
    {books.map((book) => <li key={book.id}><Panel className="kb-group-card">
      <h2><BookOpen size={18} aria-hidden="true" className="training-book-icon" /><Link href={paths.book(book.id)}>{book.name}</Link></h2>
      {book.description && <p className="muted training-clamp">{book.description}</p>}
      <BookAccess book={book} />
      <Link className="kb-more" href={paths.book(book.id)} aria-label={t("{count} in {name}", { count: count(book.articles_count, t), name: book.name })}>{count(book.articles_count, t)}<ChevronRight size={15} aria-hidden="true" /></Link>
    </Panel></li>)}
  </ul>;
}

export function ArticleStatus({ article }: { article: TrainingArticle }) {
  const t = useT();
  if (article.published === undefined) return null;
  return <span className="training-tags">
    {!article.published && <span className="pill pill-draft">{t("Draft")}</span>}
    {article.for_customers && <span className="pill pill-completed">{t("Customers")}</span>}
  </span>;
}

export function TrainingArticleList({ articles, paths, empty, showBook = false }: { articles: TrainingArticle[]; paths: TrainingPaths; empty: string; showBook?: boolean }) {
  if (!articles.length) return <Panel><p className="muted training-empty">{empty}</p></Panel>;
  return <Panel><ul className="kb-article-list">
    {articles.map((article) => <li key={article.id}>
      <span className="training-article-title"><Link href={paths.article(article.id)}><strong>{article.title}</strong></Link><ArticleStatus article={article} /></span>
      {article.summary && <p className="muted">{article.summary}</p>}
      {showBook && <small><BookOpen size={13} aria-hidden="true" /> {article.book.name}</small>}
    </li>)}
  </ul></Panel>;
}

export function TrainingReader({ article, paths, home }: { article: TrainingArticle; paths: TrainingPaths; home: { href: string; label: string }; }) {
  const t = useT();
  return <article className="kb-article">
    <nav className="kb-breadcrumbs" aria-label={t("Breadcrumb")}><Link href={home.href}>{t(home.label)}</Link><ChevronRight size={14} aria-hidden="true" />
      <Link href={paths.book(article.book.id)}>{article.book.name}</Link></nav>
    <h1>{article.title}</h1>
    <p className="muted kb-meta"><ArticleStatus article={article} />
      {article.updated_at && <small>{t("Updated {date}", { date: formatDay(article.updated_at.slice(0, 10), undefined, t.locale) })}{article.views !== undefined && ` · ${t("{views} views", { views: article.views.toLocaleString("en-US") })}`}</small>}</p>
    <Panel><ArticleBody html={article.body ?? ""} /></Panel>
  </article>;
}
