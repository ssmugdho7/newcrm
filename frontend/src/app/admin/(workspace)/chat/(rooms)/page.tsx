import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { crmApi, requireUser } from "@/lib/api";
import type { ChatIndex } from "@/lib/chat";
import { formatDate } from "@/lib/crm";

export const metadata = { title: "Team chat" };

export default async function Chat({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser("staff");
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  if (!search) return <section className="chat-room chat-blank panel"><div className="empty-state"><MessagesSquare aria-hidden="true" /><h3>Choose a conversation</h3><p>Only the people in a conversation can read it.</p></div></section>;
  const { results } = await crmApi<ChatIndex>(`/chat/rooms?${new URLSearchParams({ q: search })}`);
  return <section className="chat-room chat-found panel" aria-label="Search results">
    <header className="chat-room-head"><div><h2>Results for “{search}”</h2><p role="status">{results.length === 0 ? "No messages match." : results.length === 30 ? "The 30 newest matches." : `${results.length} ${results.length === 1 ? "message" : "messages"}.`}</p></div>
      <Link href="/admin/chat">Clear</Link></header>
    <ul className="chat-results">{results.map((result) => <li key={result.id}><Link href={`/admin/chat/${result.room_id}`}>
      <strong>{result.room}</strong><span>{result.author}: {result.text}</span><time dateTime={result.at}>{formatDate(result.at)}</time></Link></li>)}</ul>
  </section>;
}
