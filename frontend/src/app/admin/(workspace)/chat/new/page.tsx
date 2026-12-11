import Link from "next/link";
import { GroupForm, PersonPicker } from "@/components/chat/forms";
import { crmApi, requireUser } from "@/lib/api";
import type { ChatIndex } from "@/lib/chat";

export const metadata = { title: "New conversation" };

export default async function NewChat() {
  await requireUser("staff");
  const { people } = await crmApi<ChatIndex>("/chat/rooms");
  return <>
    <Link href="/admin/chat" className="back-link">Team chat</Link>
    <div className="page-heading"><div><h1>New conversation</h1><p>Only the people in a conversation can read it.</p></div></div>
    <div className="chat-new"><PersonPicker people={people} /><GroupForm people={people} /></div>
  </>;
}
