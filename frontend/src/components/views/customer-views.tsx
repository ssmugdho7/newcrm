import { Eye } from "lucide-react";
import { crmApi } from "@/lib/api";
import { businessZone } from "@/lib/follow-up";
import { requestTime, timeAgo } from "@/lib/work";

type View = { id: number; via: "link" | "portal" | null; by: string | null; viewed_at: string };
const exact = (value: string) => new Date(value).toLocaleString("en-US", { timeZone: businessZone, dateStyle: "medium", timeStyle: "short" });

/** Staff only: whether and when the customer opened this document, latest first. */
export async function CustomerViews({ type, id }: { type: string; id: number }) {
  const { data, meta } = await crmApi<{ data: View[]; meta: { total: number } }>(`/record-views?record_type=${type}&record_id=${id}`);
  if (!data.length) return <p className="field-hint no-print"><Eye size={14} aria-hidden="true" /> The customer hasn&apos;t opened this yet.</p>;
  return <details className="notice info no-print">
    <summary>Opened by the customer {meta.total === 1 ? "once" : `${meta.total} times`}, last {timeAgo(data[0].viewed_at, requestTime()).replace("Just now", "just now")}</summary>
    <ul>{data.map((view) => <li key={view.id}><time dateTime={view.viewed_at}>{exact(view.viewed_at)}</time>{view.via === "portal" ? `, ${view.by ?? "a contact"} in the portal` : view.via === "link" ? ", from the customer link" : ""}</li>)}</ul>
    {meta.total > data.length && <small>Showing the latest {data.length}.</small>}
  </details>;
}
