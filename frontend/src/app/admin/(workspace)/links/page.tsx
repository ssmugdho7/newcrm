import Link from "@/platform/link";
import { ExternalLink, Link2, Search } from "lucide-react";
import { LinkTools, NewLink } from "@/components/links/link-forms";
import styles from "@/components/links/links.module.css";
import { buttonClass, Panel } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { StaffLink, StaffLinkList } from "@/lib/staff-links";

export const generateMetadata = translatedTitle("Links");

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** Websites, suppliers and phone numbers the whole team can look up (legacy bookmarks). */
export default async function LinksPage({ searchParams }: { searchParams: Promise<{ q?: string; group?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const group = typeof query.group === "string" ? query.group.slice(0, 100) : "";
  const { data, meta } = await crmApi<StaffLinkList>(`/links?${new URLSearchParams({ ...(search && { q: search }), ...(group && { group }) })}`);
  const sections = new Map<string, StaffLink[]>();
  for (const link of data) sections.set(link.group ?? "", [...(sections.get(link.group ?? "") ?? []), link]);
  const href = (next: string) => `/admin/links?${new URLSearchParams({ ...(search && { q: search }), ...(next && { group: next }) })}`;
  return <>
    <div className="page-heading"><div><h1>{t("Links")}</h1><p>{t("Suppliers, websites and phone numbers your team uses. Everyone on staff can look them up and add their own.")}</p></div></div>
    <NewLink groups={meta.groups} />
    <form className="kb-search" role="search" action="/admin/links">
      {group && <input type="hidden" name="group" value={group} />}
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{t("Search links")}</span>
        <input name="q" type="search" defaultValue={search} placeholder={t("Search by name, tag or note")} maxLength={100} /></label>
      <button className={buttonClass()}>{t("Search")}</button>
    </form>
    <p className="kb-result-count" role="status">{data.length} {data.length === 1 ? t("link") : t("links")}{search && <> {data.length === 1 ? t("matches") : t("match")} “{search}”</>}{group && <> {t("in {group}", { group })}</>}.</p>
    {meta.groups.length > 0 && <nav className={styles.filters} aria-label={t("Groups")}>
      <Link className={buttonClass({ size: "compact" })} href={href("")} aria-current={group ? undefined : "page"}>{t("All")}</Link>
      {meta.groups.map((name) => <Link key={name} className={buttonClass({ size: "compact" })} href={href(name)} aria-current={group === name ? "page" : undefined}>{name}</Link>)}
    </nav>}
    {data.length === 0 && <Panel className="empty-state"><Link2 size={24} aria-hidden="true" /><h2>{search || group ? t("No links match") : t("No links yet")}</h2><p>{search || group ? <Link href="/admin/links">{t("Show every link")}</Link> : t("Add the first one above.")}</p></Panel>}
    {[...sections].map(([name, links]) => <section key={name} className={styles.group} aria-label={name || t("Other links")}>
      {(name || sections.size > 1) && <h2>{name || t("Other links")}</h2>}
      <ul className={styles.grid}>{links.map((link) => <li key={link.id} className={`panel ${styles.card}`}>
        <h3>{link.url ? <a className={styles.title} href={link.url} target="_blank" rel="noopener noreferrer">{link.title}<ExternalLink size={14} aria-hidden="true" /></a> : link.title}</h3>
        {link.url && <p className="muted">{host(link.url)}</p>}
        {(link.phone || link.email) && <p className={styles.contact}>
          {link.phone && <a href={`tel:${link.phone.replace(/[^\d+]/g, "")}`}>{link.phone}</a>}
          {link.email && <a href={`mailto:${link.email}`}>{link.email}</a>}
        </p>}
        {link.notes && <p className={styles.notes}>{link.notes}</p>}
        {(link.tags.length > 0 || link.is_private) && <p className={styles.tags}>{link.is_private && <span className="pill pill-review">{t("Only you")}</span>}{link.tags.map((tag) => <Link key={tag} href={`/admin/links?${new URLSearchParams({ q: tag })}`} className="pill">{tag}</Link>)}</p>}
        {link.can_edit && <LinkTools link={link} groups={meta.groups} />}
      </li>)}</ul>
    </section>)}
  </>;
}
