import { english, intlLocale, type T } from "./i18n";

export type ChecklistItem = { id: number; body: string; done: boolean; done_at: string | null; done_by: string | null; created_by: number; assigned_to?: { id: number; name: string } | null };
export type TaskComment = { id: number; body: string; author: { id: number; name: string } | null; created_at: string; can_delete: boolean };
export type TimeEntry = {
  id: number; task: { id: number; name: string } | null; project: { id: number; name: string } | null; user_id: number; user?: string | null;
  started_at: string; ended_at: string | null; minutes: number; running: boolean; note: string | null; can_delete: boolean;
};
export type TaskWork = { checklist: ChecklistItem[]; comments: TaskComment[]; time: { total_minutes: number; entries: TimeEntry[] } };
export type Activity = { id: number; action: string; summary: string; user: string | null; task: { id: number; name: string } | null; created_at: string };
export type ProjectTime = { total_minutes: number; people: { name: string | null; minutes: number }[]; tasks: { id: number; name: string | null; minutes: number }[]; entries: TimeEntry[] };

export function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/** "Just now", "5 min ago", "3 h ago", then a short date. Fixed time zone so server and browser agree. */
export function timeAgo(iso: string, now = Date.now(), t: T = english) {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return t("Just now");
  if (seconds < 3600) return t("{count} min ago", { count: Math.floor(seconds / 60) });
  if (seconds < 86400) return t("{count} h ago", { count: Math.floor(seconds / 3600) });
  return new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", day: "numeric", timeZone: "America/New_York" }).format(new Date(iso));
}

export function clock(iso: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(iso));
}

/** Parses "1:30", "1h 30m", "90", "1.5h" into minutes. */
export function parseDuration(raw: string): number | null {
  const value = raw.trim().toLowerCase();
  let match = value.match(/^(\d{1,2}):([0-5]\d)$/);
  if (match) return Number(match[1]) * 60 + Number(match[2]);
  match = value.match(/^(?:(\d{1,2}(?:\.\d+)?)\s*h)?\s*(?:(\d{1,3})\s*m(?:in)?)?$/);
  if (match && (match[1] || match[2])) return Math.round(Number(match[1] ?? 0) * 60) + Number(match[2] ?? 0);
  if (/^\d{1,3}$/.test(value)) return Number(value);
  return null;
}

/** Request time for relative labels; passed down so server and browser render the same text. */
export function requestTime() {
  return Date.now();
}
