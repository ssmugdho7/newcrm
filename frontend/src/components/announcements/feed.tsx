import "server-only";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { ArticleBody } from "@/components/knowledge-base/reader";
import { Panel } from "@/components/ui";
import { crmApi, getT } from "@/lib/api";
import type { Announcement } from "@/lib/announcements";
import { formatDay } from "@/lib/sales";
import type { T } from "@/lib/i18n";
import { DismissButton } from "./dismiss-button";
import { useT } from "#use-t";

const when = (item: Announcement, t: T) => item.created_at ? formatDay(item.created_at.slice(0, 10), undefined, t.locale) : "";

/** Announcements the person hasn't dismissed, newest first, on the staff overview and the portal home. */
export async function AnnouncementFeed({ allHref }: { allHref: string }) {
  const t = await getT();
  const items = await crmApi<{ data: Announcement[] }>("/announcements?unread=1").then((result) => result.data).catch(() => []);
  if (!items.length) return null;
  const shown = items.slice(0, 3);
  return <section className="announcement-feed" aria-labelledby="announcement-feed-title">
    <h2 id="announcement-feed-title" className="visually-hidden">{t("Announcements")}</h2>
    {shown.map((item) => <article className="announcement-card" key={item.id} aria-labelledby={`announcement-${item.id}-title`}>
      <span className="announcement-icon" aria-hidden="true"><Megaphone size={18} /></span>
      <div className="announcement-text">
        <h3 id={`announcement-${item.id}-title`}>{item.name}</h3>
        {item.excerpt && <p>{item.excerpt}</p>}
        <small className="muted">{when(item, t)}{item.author && <> · {item.author}</>} · <Link href={`${allHref}#announcement-${item.id}`}>{t("Read it all")}</Link></small>
      </div>
      <DismissButton id={item.id} name={item.name} compact />
    </article>)}
    {items.length > shown.length && <p className="announcement-more"><Link href={allHref}>{t(items.length - shown.length === 1 ? "{count} more announcement" : "{count} more announcements", { count: items.length - shown.length })}</Link></p>}
  </section>;
}

/** Every announcement for this person, in full. Dismissed ones stay here, marked as read. */
export function AnnouncementList({ items, admin = false }: { items: Announcement[]; admin?: boolean }) {
  const t = useT();
  if (!items.length) return <Panel><div className="empty-state"><Megaphone size={28} aria-hidden="true" /><h3>{t("No announcements")}</h3><p>{t("News from Smart Choice will appear here.")}</p></div></Panel>;
  return <ol className="announcement-list">
    {items.map((item) => <li key={item.id} id={`announcement-${item.id}`}><Panel className="announcement-entry">
      <header>
        <div><h2>{item.name}</h2>
          <p className="muted"><small>{when(item, t)}{item.author && <> · {item.author}</>}{item.dismissed && <> · {t("Dismissed")}</>}</small></p></div>
        {!item.dismissed && !admin && <DismissButton id={item.id} name={item.name} />}
      </header>
      <ArticleBody html={item.message} />
    </Panel></li>)}
  </ol>;
}
