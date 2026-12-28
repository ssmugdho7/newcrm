"use client";
import Link from "@/platform/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlarmClock, Bell, BellRing, CalendarDays, ClipboardList, Eye, MessageSquare, MessagesSquare, UsersRound } from "lucide-react";
import { fetchNotifications, markNotificationsRead } from "@/lib/follow-up-actions";
import type { CrmNotice } from "@/lib/follow-up";
import { chatChangedEvent } from "@/lib/chat";
import { timeAgo } from "@/lib/work";
import { AlarmRinger } from "@/components/alarms/alarm-ringer";
import type { RingingAlarm } from "@/lib/alarms";
import { useT } from "@/components/i18n-provider";

const icons: Record<string, typeof Bell> = { "reminder.due": BellRing, "alarm.due": AlarmClock, "appointment.invited": CalendarDays, "appointment.changed": CalendarDays, "task.assigned": ClipboardList, "task.comment": MessageSquare, "lead.assigned": UsersRound, "record.viewed": Eye };

export function NotificationBell({ initial, now }: { initial: { data: CrmNotice[]; unread: number; chat_unread?: number; alarms?: RingingAlarm[] }; now: number }) {
  const t = useT();
  const [feed, setFeed] = useState(initial);
  const [open, setOpen] = useState(false);
  const [clock, setClock] = useState(now);
  const [, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const poll = () => { if (document.visibilityState === "visible") fetchNotifications().then((next) => { if (next) { setFeed(next); setClock(Date.now()); } }); };
    const timer = window.setInterval(poll, 60_000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener(chatChangedEvent, poll);
    return () => { window.removeEventListener(chatChangedEvent, poll); window.clearInterval(timer); document.removeEventListener("visibilitychange", poll); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const markRead = (ids?: number[]) => start(async () => {
    setFeed((current) => ({ ...current, data: current.data.map((n) => !ids || ids.includes(n.id) ? { ...n, read: true } : n), unread: ids ? Math.max(0, current.unread - ids.filter((id) => current.data.some((n) => n.id === id && !n.read)).length) : 0 }));
    const unread = await markNotificationsRead(ids);
    if (unread !== null) setFeed((current) => ({ ...current, unread }));
  });

  const chat = feed.chat_unread ?? 0;
  return <><AlarmRinger alarms={feed.alarms ?? []} /><Link href="/admin/chat" className="icon-button chat-link" aria-label={chat ? t("Team messages, {chat} unread", { chat }) : t("Team messages")}>
    <MessagesSquare size={18} aria-hidden="true" />{chat > 0 && <span className="bell-badge" aria-hidden="true">{chat > 9 ? "9+" : chat}</span>}
  </Link>
  <div className="bell" ref={box}>
    <button type="button" className="icon-button bell-button" aria-label={feed.unread ? t("Notifications, {unread} unread", { unread: feed.unread }) : t("Notifications")} aria-expanded={open} aria-haspopup="dialog"
      onClick={() => { setOpen(!open); setClock(Date.now()); }}>
      <Bell size={18} aria-hidden="true" />{feed.unread > 0 && <span className="bell-badge" aria-hidden="true">{feed.unread > 9 ? "9+" : feed.unread}</span>}
    </button>
    {open && <div className="bell-panel" role="dialog" aria-label={t("Notifications")}>
      <header><strong>{t("Notifications")}</strong>{feed.unread > 0 && <button type="button" className="text-button" onClick={() => markRead()}>{t("Mark all read")}</button>}</header>
      {feed.data.length ? <ul>{feed.data.map((notice) => {
        const Icon = icons[notice.kind] ?? Bell;
        const body = <><span className="bell-icon" aria-hidden="true"><Icon size={15} /></span>
          <span className="bell-text"><span>{notice.title}</span>{notice.body && <small>{notice.body}</small>}<time dateTime={notice.created_at}>{timeAgo(notice.created_at, clock, t)}</time></span>
          {!notice.read && <span className="bell-dot" aria-label={t("Unread")} />}</>;
        return <li key={notice.id} className={notice.read ? undefined : "unread"}>
          {notice.url ? <Link href={notice.url} onClick={() => { setOpen(false); if (!notice.read) markRead([notice.id]); }}>{body}</Link>
            : <button type="button" onClick={() => markRead([notice.id])}>{body}</button>}
        </li>;
      })}</ul> : <p className="bell-empty">{t("You're all caught up.")}</p>}
      <footer><Link href="/admin/reminders" onClick={() => setOpen(false)}>{t("My reminders")}</Link><Link href="/admin/alarms" onClick={() => setOpen(false)}>{t("My alarms")}</Link><Link href="/admin/calendar" onClick={() => setOpen(false)}>{t("Calendar")}</Link></footer>
    </div>}
  </div></>;
}
