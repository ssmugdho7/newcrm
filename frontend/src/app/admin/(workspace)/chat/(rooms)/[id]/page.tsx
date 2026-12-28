import { notFound } from "@/platform/navigation";
import { Conversation } from "@/components/chat/conversation";
import { ApiError, crmApi, requireUser, translatedTitle } from "@/lib/api";
import { chatIdPattern, type ChatFeed } from "@/lib/chat";

export const generateMetadata = translatedTitle("Conversation");

export default async function ChatConversation({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("staff");
  const { id } = await params;
  if (!chatIdPattern.test(id)) notFound();
  const feed = await crmApi<ChatFeed>(`/chat/rooms/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <Conversation key={feed.data.id} initial={feed} />;
}
