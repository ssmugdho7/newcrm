import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { GroupExit, GroupForm } from "@/components/chat/forms";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { chatIdPattern, type ChatFeed, type ChatIndex } from "@/lib/chat";

export const generateMetadata = translatedTitle("Group details");

export default async function ChatSettings({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { id } = await params;
  if (!chatIdPattern.test(id)) notFound();
  const [{ data: room }, { people }] = await Promise.all([
    crmApi<ChatFeed>(`/chat/rooms/${id}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    }),
    crmApi<ChatIndex>("/chat/rooms"),
  ]);
  if (room.kind !== "group") notFound();
  return <>
    <Link href={`/admin/chat/${room.id}`} className="back-link">{t("Back to the conversation")}</Link>
    <div className="page-heading"><div><h1>{room.name}</h1><p>{room.can_manage ? t("Rename the group or change who is in it.") : t("The person who started the group, or an administrator in it, can change it.")}</p></div></div>
    <div className="chat-new">
      {room.can_manage ? <GroupForm room={room} people={people} />
        : <Panel className="lead-form"><h2>{t("People")}</h2><ul className="chat-member-names">{room.members.map((member) => <li key={member.id}>{member.name}{!member.active && ` ${t("(no longer on the team)")}`}</li>)}</ul></Panel>}
      <GroupExit room={room} />
    </div>
  </>;
}
