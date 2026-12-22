import Link from "next/link";
import { BookOpen, ChevronRight, Search } from "lucide-react";
import { buttonClass, Panel } from "@/components/ui";
import { formatDay } from "@/lib/sales";
import type { T } from "@/lib/i18n";
import { groupColor, type PublicKbArticle, type PublicKbGroup, type PublicKbIndex } from "@/lib/knowledge-base";
import { useT } from "#use-t";

/**
 * Article HTML. The API cleans it with an allow-list (no scripts, styles, event handlers or
 * unsafe links) every time it is saved or imported, so it is rendered as is.
 */
export function ArticleBody({ html }: { html: string }) {
  return <div className="kb-body" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function GroupSwatch({ color }: { color: string | null | undefined }) {
  return <span className="kb-swatch" style={{ background: groupColor(color) }} aria-hidden="true" />;
}

export function KbSearch({ base, query, label }: { base: string; query?: string; label?: string }) {
  const t = useT();
  return <form action={base} className="kb-search" role="search">
    <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{label ?? t("Search help articles")}</span>
      <input name="q" type="search" defaultValue={query} placeholder={t("Search for an answer…")} maxLength={100} /></label>
    <button className={buttonClass({ variant: "primary" })}>{t("Search")}</button>
  </form>;
}

/** Home page: every group with its first articles, or search results. */
export function KbIndex({ data, base, query }: { data: PublicKbIndex; base: string; query?: string }) {
  const t = useT();
  if (query) return <>
    <p className="kb-result-count" role="status">{t(data.meta?.total === 1 ? "{count} article matches “{query}”." : "{count} articles match “{query}”.", { count: data.meta?.total ?? 0, query })}</p>
    <KbArticleList articles={data.articles ?? []} base={base} empty={t("Try other words, or browse the groups below.")} />
    <KbPages meta={data.meta} href={(page) => `${base}?${new URLSearchParams({ q: query, page: String(page) })}`} />
    <h2 className="kb-section-title">{t("Browse by topic")}</h2>
    <KbGroupGrid groups={data.groups} base={base} t={t} />
  </>;
  if (!data.groups.length) return <Panel><div className="empty-state"><BookOpen size={28} aria-hidden="true" /><h3>{t("No articles yet")}</h3><p>{t("Help articles will appear here.")}</p></div></Panel>;
  return <KbGroupGrid groups={data.groups} base={base} withArticles t={t} />;
}

function KbGroupGrid({ groups, base, withArticles = false, t }: { groups: PublicKbGroup[]; base: string; withArticles?: boolean; t: T }) {
  return <ul className="kb-groups">
    {groups.map((group) => <li key={group.slug}><Panel className="kb-group-card">
      <h2><GroupSwatch color={group.color} /><Link href={`${base}/category/${group.slug}`}>{group.name}</Link></h2>
      {group.description && <p className="muted">{group.description}</p>}
      {withArticles && group.articles && <ul className="kb-links">{group.articles.map((article) => <li key={article.slug}><Link href={`${base}/article/${article.slug}`}>{article.subject}</Link></li>)}</ul>}
      <Link className="kb-more" href={`${base}/category/${group.slug}`}>{group.articles_count === 1 ? t("1 article") : t("All {count} articles", { count: group.articles_count })}<ChevronRight size={15} aria-hidden="true" /></Link>
    </Panel></li>)}
  </ul>;
}

export function KbArticleList({ articles, base, empty }: { articles: PublicKbArticle[]; base: string; empty: string }) {
  if (!articles.length) return <Panel><p className="muted">{empty}</p></Panel>;
  return <Panel><ul className="kb-article-list">
    {articles.map((article) => <li key={article.slug}>
      <Link href={`${base}/article/${article.slug}`}><strong>{article.subject}</strong></Link>
      <p className="muted">{article.excerpt}</p>
      <small><GroupSwatch color={article.group.color} />{article.group.name}</small>
    </li>)}
  </ul></Panel>;
}

export function KbPages({ meta, href }: { meta?: PublicKbIndex["meta"]; href: (page: number) => string }) {
  const t = useT();
  if (!meta || meta.last_page <= 1) return null;
  return <nav className="table-footer" aria-label={t("Pages")}>
    {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(meta.current_page - 1)}>{t("Previous")}</Link>}
    <span>{t("Page {page} of {pages}", { page: meta.current_page, pages: meta.last_page })}</span>
    {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(meta.current_page + 1)}>{t("Next")}</Link>}
  </nav>;
}

export function KbArticle({ article, base }: { article: PublicKbArticle; base: string }) {
  const t = useT();
  return <div className="kb-article-layout">
    <article className="kb-article">
      <nav className="kb-breadcrumbs" aria-label={t("Breadcrumb")}><Link href={base}>{t("Help center")}</Link><ChevronRight size={14} aria-hidden="true" />
        <Link href={`${base}/category/${article.group.slug}`}>{article.group.name}</Link></nav>
      <h1>{article.subject}</h1>
      {article.updated_at && <p className="muted"><small>{t("Updated {date}", { date: formatDay(article.updated_at.slice(0, 10), undefined, t.locale) })}</small></p>}
      <Panel><ArticleBody html={article.body ?? ""} /></Panel>
    </article>
    {article.related && article.related.length > 0 && <aside className="kb-related" aria-labelledby="kb-related-title">
      <h2 id="kb-related-title">{t("More in {name}", { name: article.group.name })}</h2>
      <ul className="kb-links">{article.related.map((item) => <li key={item.slug}><Link href={`${base}/article/${item.slug}`}>{item.subject}</Link></li>)}</ul>
    </aside>}
  </div>;
}
