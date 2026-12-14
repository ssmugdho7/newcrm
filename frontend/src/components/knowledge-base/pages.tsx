import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ApiError, crmApi } from "@/lib/api";
import { english, type T } from "@/lib/i18n";
import { kbSlugPattern, type PublicKbArticle, type PublicKbIndex } from "@/lib/knowledge-base";
import { KbArticle, KbArticleList, KbIndex, KbPages, KbSearch, GroupSwatch } from "./reader";

/**
 * The help center pages, shared by the public site (/knowledge-base, the legacy CRM's paths)
 * and the customer portal (/portal/help). Both read the same public API.
 */
type Search = Promise<{ q?: string; page?: string }>;

const pageNumber = (page?: string) => typeof page === "string" && /^\d{1,5}$/.test(page) ? Math.max(1, Number(page)) : 1;
const searchText = (q?: string) => typeof q === "string" ? q.trim().slice(0, 100) : "";

async function publicApi<T>(path: string): Promise<T> {
  return crmApi<T>(path, { authenticated: false }).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
}

export async function KbHomePage({ base, searchParams, t = english }: { base: string; searchParams: Search; t?: T }) {
  const { q, page } = await searchParams;
  const query = searchText(q);
  const params = new URLSearchParams(query ? { q: query, page: String(pageNumber(page)) } : {});
  const { data } = await publicApi<{ data: PublicKbIndex }>(`/public/knowledge-base${query ? `?${params}` : ""}`);
  return <>
    <div className="kb-hero"><h1>{t("How can we help?")}</h1><p>{t("Answers about appointments, estimates, invoices, projects and more.")}</p>
      <KbSearch base={base} query={query} t={t} /></div>
    <KbIndex data={data} base={base} query={query} t={t} />
  </>;
}

export async function KbCategoryPage({ base, slug, searchParams, t = english }: { base: string; slug: string; searchParams: Search; t?: T }) {
  if (!kbSlugPattern.test(slug)) notFound();
  const { page } = await searchParams;
  const params = new URLSearchParams({ group: slug, page: String(pageNumber(page)) });
  const { data } = await publicApi<{ data: PublicKbIndex }>(`/public/knowledge-base?${params}`);
  const group = data.group;
  if (!group) notFound();
  return <>
    <nav className="kb-breadcrumbs" aria-label={t("Breadcrumb")}><Link href={base}>{t("Help center")}</Link></nav>
    <div className="page-heading"><div><h1><GroupSwatch color={group.color} />{group.name}</h1>{group.description && <p>{group.description}</p>}</div></div>
    <KbSearch base={base} t={t} />
    <KbArticleList articles={data.articles ?? []} base={base} empty={t("No articles in this group yet.")} />
    <KbPages meta={data.meta} href={(next) => `${base}/category/${slug}?page=${next}`} t={t} />
  </>;
}

/** One fetch per request, shared by the page and its title, so a visit counts one view. */
export const loadArticle = cache(async (slug: string) => {
  if (!kbSlugPattern.test(slug)) notFound();
  return (await publicApi<{ data: PublicKbArticle }>(`/public/knowledge-base/articles/${slug}`)).data;
});

export async function KbArticlePage({ base, slug, t = english }: { base: string; slug: string; t?: T }) {
  return <KbArticle article={await loadArticle(slug)} base={base} t={t} />;
}
