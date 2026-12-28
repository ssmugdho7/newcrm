import Link from "@/platform/link";
import { Search } from "lucide-react";
import { SavedRepliesPanel } from "@/components/support/saved-replies";
import { buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { SavedReplyPage } from "@/lib/saved-replies";

export const generateMetadata = translatedTitle("Saved replies");

/** Every staff member can read saved replies; administrators add, change and delete them. */
export default async function SavedReplies({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { q, page } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const number = typeof page === "string" && /^\d{1,5}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const params = new URLSearchParams({ page: String(number) });
  if (search) params.set("q", search);
  const result = await crmApi<SavedReplyPage>(`/support/predefined-replies?${params}`);
  const href = (next: number) => `/admin/support/replies?${new URLSearchParams({ ...(search ? { q: search } : {}), page: String(next) })}`;
  return <>
    <Link href="/admin/support" className="back-link">{t("Back to support tickets")}</Link>
    <div className="page-heading"><div><h1>{t("Saved replies")}</h1><p>{result.can_manage ? t("Ready-made answers staff insert into a ticket reply and adjust before sending.") : t("Ready-made answers staff insert into a ticket reply and adjust before sending. Ask an administrator to add or change one.")}</p></div></div>
    <form className="kb-search" role="search" action="/admin/support/replies">
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{t("Search saved replies")}</span>
        <input name="q" type="search" defaultValue={search} placeholder={t("Search by name or words in the reply")} maxLength={100} /></label>
      <button className={buttonClass({ variant: "primary" })}>{t("Search")}</button>
    </form>
    <p className="kb-result-count" role="status">{result.meta.total} {result.meta.total === 1 ? t("saved reply") : t("saved replies")}{search && <> {t("match “{search}”", { search })}</>}.</p>
    <SavedRepliesPanel replies={result.data} editable={result.can_manage} />
    {result.meta.last_page > 1 && <nav className="table-footer" data-rows={result.meta.total} data-pages={result.meta.last_page} aria-label={t("Pages")}>
      {result.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(result.meta.current_page - 1)}>{t("Previous")}</Link>}
      <span>{t("Page {current_page} of {last_page}", { current_page: result.meta.current_page, last_page: result.meta.last_page })}</span>
      {result.meta.current_page < result.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(result.meta.current_page + 1)}>{t("Next")}</Link>}
    </nav>}
  </>;
}
