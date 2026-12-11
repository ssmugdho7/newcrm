import { RoomList } from "@/components/chat/room-list";
import { crmApi, requireUser } from "@/lib/api";
import type { ChatIndex } from "@/lib/chat";
import { requestTime } from "@/lib/work";

export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  await requireUser("staff");
  const { data } = await crmApi<ChatIndex>("/chat/rooms");
  return <div className="chat"><RoomList initial={data} now={requestTime()} />{children}</div>;
}
