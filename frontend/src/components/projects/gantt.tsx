"use client";

import Link from "@/platform/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useT } from "@/components/i18n-provider";
import { intlLocale } from "@/lib/i18n";
import { formatDay } from "@/lib/sales";

export type GanttBar = { id: string; name: string; href?: string; from: string | null; to: string | null; tone?: string; color?: string | null; percent?: number; note?: string };
export type GanttGroup = { id: string; name: string; bars: GanttBar[] };
const scales = { day: { label: "Day", px: 34 }, week: { label: "Week", px: 12 }, month: { label: "Month", px: 4 }, year: { label: "Year", px: 1 } } as const;
type Scale = keyof typeof scales;

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const span = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);

/** Bars on a calendar, grouped, as on the legacy Gantt page. The names stay in view while the calendar scrolls. */
export function Gantt({ label, groups, today, deadline, legend = [], start = "month", empty }: { legend?: { tone: string; label: string }[]; label: string; groups: GanttGroup[]; today: string; deadline?: string | null; start?: Scale; empty: string }) {
  const t = useT();
  const [scale, setScale] = useState<Scale>(start);
  const scroller = useRef<HTMLDivElement>(null);
  const px = scales[scale].px;
  const range = useMemo(() => {
    const days = groups.flatMap(({ bars }) => bars.flatMap(({ from, to }) => [from, to])).concat(today, deadline ?? null).filter((day): day is string => Boolean(day)).sort();
    const first = new Date(at(days[0]) - 7 * DAY), last = at(days[days.length - 1]) + 14 * DAY;
    first.setUTCDate(1);
    // Wide enough to fill the screen, however short the work is.
    return { from: iso(first.getTime()), days: Math.min(3660, Math.max(Math.ceil(1000 / px), Math.round((last - first.getTime()) / DAY) + 1)) };
  }, [groups, today, deadline, px]);
  const months = useMemo(() => {
    const list: { key: string; left: number; width: number; label: string }[] = [];
    const format = new Intl.DateTimeFormat(intlLocale(t.locale), scale === "year" ? { year: "numeric", timeZone: "UTC" } : { month: "short", year: "numeric", timeZone: "UTC" });
    for (let time = at(range.from); time < at(range.from) + range.days * DAY;) {
      const date = new Date(time), next = scale === "year" ? Date.UTC(date.getUTCFullYear() + 1, 0, 1) : Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
      const left = Math.round((time - at(range.from)) / DAY);
      list.push({ key: iso(time), left, width: Math.min(range.days - left, Math.round((next - time) / DAY)), label: format.format(date) });
      time = next;
    }
    return list;
  }, [range, scale, t.locale]);
  useEffect(() => {
    // Open on today, a little to the left so what just ended is in view.
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, span(range.from, today) * px - 120);
  }, [px, range.from, today]);
  const drawn = groups.filter(({ bars }) => bars.length);
  if (!drawn.length) return <div className="empty-state"><p>{empty}</p></div>;
  const say = (day: string) => formatDay(day, undefined, t.locale);
  return <div className="gantt" style={{ "--day": `${px}px`, "--days": range.days } as CSSProperties}>
    <div className="segmented-choice no-print" role="group" aria-label={t("Scale")}>{(Object.keys(scales) as Scale[]).map((name) => <button key={name} type="button" aria-pressed={scale === name} onClick={() => setScale(name)}>{t(scales[name].label)}</button>)}</div>
    <div className="gantt-scroll" ref={scroller} tabIndex={0} role="region" aria-label={label}>
      <div className="gantt-head"><span className="gantt-name" /><span className="gantt-track">{months.map((month) => <span key={month.key} className="gantt-month" style={{ left: month.left * px, width: month.width * px }}>{month.width * px > 44 && month.label}</span>)}
        {scale === "day" && Array.from({ length: range.days }, (_, index) => <span key={index} className="gantt-day" style={{ left: index * px }}>{new Date(at(range.from) + index * DAY).getUTCDate()}</span>)}</span></div>
      {drawn.map((group) => <div key={group.id} className="gantt-group">
        {group.name && <p className="gantt-title"><span>{group.name}</span></p>}
        <ul>{group.bars.map((bar) => {
          const from = bar.from ?? bar.to!, to = bar.to && bar.to >= from ? bar.to : from;
          const title = `${bar.name}: ${bar.from ? say(bar.from) : "—"} – ${bar.to ? say(bar.to) : t("no end date")}${bar.note ? `, ${bar.note}` : ""}`;
          return <li key={bar.id}>
            <span className="gantt-name">{bar.href ? <Link href={bar.href}>{bar.name}</Link> : bar.name}{bar.note && <small>{bar.note}</small>}</span>
            <span className="gantt-track"><span className={`gantt-bar tone-${bar.tone ?? "in_progress"}${bar.to ? "" : " open-end"}`} title={title}
              style={{ left: span(range.from, from) * px, width: Math.max(8, (span(from, to) + 1) * px), ...(bar.color ? { "--bar": bar.color } : {}) } as CSSProperties}>
              {bar.percent !== undefined && <span style={{ width: `${bar.percent}%` }} />}<span className="visually-hidden">{title}</span></span></span></li>;
        })}</ul></div>)}
      <span className="gantt-now" style={{ "--at": span(range.from, today) } as CSSProperties} aria-hidden="true" />
      {deadline && <span className="gantt-now gantt-deadline" style={{ "--at": span(range.from, deadline) + 1 } as CSSProperties} aria-hidden="true" />}
    </div>
    <p className="gantt-key muted"><span className="key-now" aria-hidden="true" />{t("Today")}{deadline && <><span className="key-deadline" aria-hidden="true" />{t("Deadline")}, {say(deadline)}</>}{legend.map((item) => <span key={item.tone} className="gantt-tone"><span className={`gantt-bar tone-${item.tone}`} aria-hidden="true" />{item.label}</span>)}</p>
  </div>;
}
