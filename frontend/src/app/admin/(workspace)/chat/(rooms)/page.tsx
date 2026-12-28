import Link from "@/platform/link";
import { MessagesSquare } from "lucide-react";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { ChatIndex } from "@/lib/chat";
import { formatDate } from "@/lib/crm";

export const generateMetadata = translatedTitle("Team chat");

export default async function Chat({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  if (!search) return <section className="chat-room chat-blank panel"><div className="empty-state"><MessagesSquare aria-hidden="true" /><h3>{t("Choose a conversation")}</h3><p>{t("Only the people in a conversation can read it.")}</p></div></section>;
  const { results } = await crmApi<ChatIndex>(`/chat/rooms?${new URLSearchParams({ q: search })}`);
  return <section className="chat-room chat-found panel" aria-label={t("Search results")}>
    <header className="chat-room-head"><div><h2>{t("Results for “{search}”", { search })}</h2><p role="status">{results.length === 0 ? t("No messages match.") : results.length === 30 ? t("The 30 newest matches.") : `${results.length} ${results.length === 1 ? t("message") : t("messages")}.`}</p></div>
      <Link href="/admin/chat">{t("Clear")}</Link></header>
    <ul className="chat-results">{results.map((result) => <li key={result.id}><Link href={`/admin/chat/${result.room_id}`}>
      <strong>{result.room}</strong><span>{result.author}: {result.text}</span><time dateTime={result.at}>{formatDate(result.at, t.locale)}</time></Link></li>)}</ul>
  </section>;
}
