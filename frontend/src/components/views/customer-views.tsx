import { Eye } from "lucide-react";
import { crmApi, getT } from "@/lib/api";
import { businessZone } from "@/lib/follow-up";
import { requestTime, timeAgo } from "@/lib/work";
import { intlLocale, type T } from "@/lib/i18n";

type View = { id: number; via: "link" | "portal" | null; by: string | null; viewed_at: string };
const exact = (value: string, t: T) => new Date(value).toLocaleString(intlLocale(t.locale), { timeZone: businessZone, dateStyle: "medium", timeStyle: "short" });

/** Staff only: whether and when the customer opened this document, latest first. */
export async function CustomerViews({ type, id }: { type: string; id: number }) {
  const t = await getT();
  const { data, meta } = await crmApi<{ data: View[]; meta: { total: number } }>(`/record-views?record_type=${type}&record_id=${id}`);
  if (!data.length) return <p className="field-hint no-print"><Eye size={14} aria-hidden="true" /> {t("The customer hasn't opened this yet.")}</p>;
  return <details className="notice info no-print">
    <summary>{meta.total === 1 ? t("Opened by the customer once, last {time}", { time: timeAgo(data[0].viewed_at, requestTime(), t).replace("Just now", "just now") }) : t("Opened by the customer {total} times, last {time}", { total: meta.total, time: timeAgo(data[0].viewed_at, requestTime(), t).replace("Just now", "just now") })}</summary>
    <ul>{data.map((view) => <li key={view.id}><time dateTime={view.viewed_at}>{exact(view.viewed_at, t)}</time>{view.via === "portal" ? t(", {by} in the portal", { by: t(view.by ?? "a contact") }) : view.via === "link" ? `, ${t("from the customer link")}` : ""}</li>)}</ul>
    {meta.total > data.length && <small>{t("Showing the latest {count}.", { count: data.length })}</small>}
  </details>;
}
