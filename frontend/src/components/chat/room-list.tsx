"use client";

import { useEffect, useState } from "react";
import Link from "@/platform/link";
import { usePathname } from "@/platform/router";
import { Plus, Search, UsersRound } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { askCrm } from "@/lib/ask-crm";
import { chatChangedEvent, type ChatIndex, type ChatRoomSummary } from "@/lib/chat";
import { initials } from "@/lib/crm";
import { timeAgo } from "@/lib/work";
import { useT } from "@/components/i18n-provider";

/** My conversations. Refreshes every 20 seconds while the page is visible, and right after I read or send something. */
export function RoomList({ initial, now }: { initial: ChatRoomSummary[]; now: number }) {
  const t = useT();
  const path = usePathname();
  const [rooms, setRooms] = useState(initial);
  const [clock, setClock] = useState(now);
  useEffect(() => {
    let live = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const response = await askCrm("/chat/rooms").catch(() => null);
      if (!response?.ok || !live) return;
      const index = await response.json().catch(() => null) as ChatIndex | null;
      if (live && index) { setRooms(index.data); setClock(Date.now()); }
    };
    const timer = window.setInterval(load, 20_000);
    document.addEventListener("visibilitychange", load);
    window.addEventListener(chatChangedEvent, load);
    return () => { live = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", load); window.removeEventListener(chatChangedEvent, load); };
  }, []);

  return <aside className="chat-list panel" aria-label={t("Conversations")}>
    <div className="chat-list-head"><h1>{t("Team chat")}</h1>
      <Link href="/admin/chat/new" className={buttonClass({ variant: "primary", size: "compact" })}><Plus size={16} aria-hidden="true" />{t("New")}</Link></div>
    <form action="/admin/chat" role="search" className="chat-search">
      <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search my messages")}</span>
        <input type="search" name="q" maxLength={100} placeholder={t("Search my messages…")} /></label>
    </form>
    {rooms.length ? <ul>{rooms.map((room) => {
      const href = `/admin/chat/${room.id}`;
      return <li key={room.id}><Link href={href} aria-current={path === href ? "page" : undefined} className={room.unread ? "unread" : undefined}>
        <span className="avatar" aria-hidden="true">{room.kind === "group" ? <UsersRound size={16} /> : initials(room.name)}</span>
        <span className="chat-list-text"><strong>{room.name}</strong>
          <small>{room.last ? <>{(room.kind === "group" || room.last.author === "You") && room.last.author && `${room.last.author === "You" ? t("You") : room.last.author.split(" ")[0]}: `}{room.last.text}</> : t("No messages yet")}</small></span>
        <span className="chat-list-side">{room.last && <time dateTime={room.last.at}>{timeAgo(room.last.at, clock, t)}</time>}
          {room.unread > 0 && <span className="chat-count"><span className="visually-hidden">{t("Unread:")} </span>{room.unread > 99 ? "99+" : room.unread}</span>}</span>
      </Link></li>;
    })}</ul> : <p className="chat-list-empty">{t("No conversations yet. Choose New to message someone.")}</p>}
  </aside>;
}
