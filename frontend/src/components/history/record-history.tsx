import Link from "@/platform/link";
import { History } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, getT } from "@/lib/api";
import { businessZone } from "@/lib/follow-up";
import { requestTime, timeAgo } from "@/lib/work";
import { intlLocale } from "@/lib/i18n";

type Entry = { id: number; action: string; summary: string; actor: string | null; created_at: string | null };
export type HistoryType = "lead" | "estimate" | "invoice" | "credit_note";

/** Read-only history of a lead or sales document, newest first, 20 at a time. `page` comes from ?history=. */
export async function RecordHistory({ type, id, page, href }: { type: HistoryType; id: number; page: string | undefined; href: string }) {
  const t = await getT();
  const number = page && /^\d{1,5}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const { data, meta } = await crmApi<{ data: Entry[]; meta: { current_page: number; last_page: number; total: number } }>(
    `/record-activity?record_type=${type}&record_id=${id}&page=${number}`);
  const now = requestTime();
  const at = (target: number) => href.includes("?") ? `${href}&history=${target}#history` : `${href}?history=${target}#history`;
  return <Panel className="work-panel no-print" id="history" aria-labelledby={`history-${type}-${id}`}>
    <header className="work-heading"><History size={17} aria-hidden="true" /><h2 id={`history-${type}-${id}`}>{t("History")}</h2>
      {meta.total > 0 && <span className="work-count">{meta.total}</span>}</header>
    {data.length ? <ol className="timeline">{data.map((entry) => <li key={entry.id}>
      <span className="metric-icon blue"><History size={14} aria-hidden="true" /></span>
      <p>{entry.summary}{entry.actor && <span className="muted"> · {entry.actor}</span>}</p>
      {entry.created_at && <time dateTime={entry.created_at} title={new Date(entry.created_at).toLocaleString(intlLocale(t.locale), { timeZone: businessZone })}>{timeAgo(entry.created_at, now, t)}</time>}
    </li>)}</ol> : <p className="work-empty">{t("Changes such as status updates, emails and payments will show up here.")}</p>}
    {meta.last_page > 1 && <nav className="pager timeline-more" aria-label={t("History pages")}>
      {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={at(meta.current_page - 1)} scroll={false}>{t("Newer")}</Link>}
      {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={at(meta.current_page + 1)} scroll={false}>{t("Older")}</Link>}
    </nav>}
  </Panel>;
}
