"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requireUser } from "./api";
import { chatFileLimit, type ChatActionState, type ChatMessage, type ChatMessageState, type ChatRoom } from "./chat";

const validId = (id: number) => Number.isSafeInteger(id) && id > 0;

function failure(error: unknown): ChatActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 403) return { message: "You can't change this." };
    if (error.status === 404) return { message: "This conversation or message is no longer available to you." };
    if (error.status === 429) return { message: "That's a lot of messages. Wait a minute and try again." };
  }
  return { message: "That didn't go through. Try again." };
}

const chosen = (data: FormData) => data.getAll("member_ids").map(Number).filter(validId);

/** Opens the conversation with one person; the API returns the existing one if there is one. */
export async function openConversation(person: number): Promise<ChatActionState> {
  await requireUser("staff");
  if (!validId(person)) return { message: "Choose a person." };
  let room: ChatRoom;
  try {
    room = (await crmApi<{ data: ChatRoom }>("/chat/rooms", { method: "POST", body: { user_id: person } })).data;
  } catch (error) {
    return failure(error);
  }
  redirect(`/admin/chat/${room.id}`);
}

/** Creates a group (id null) or saves its name and people. */
export async function saveGroup(id: number | null, _: ChatActionState, data: FormData): Promise<ChatActionState> {
  await requireUser("staff");
  if (id !== null && !validId(id)) return { message: "Invalid group." };
  const body = { name: String(data.get("name") ?? "").trim(), member_ids: chosen(data) };
  if (!body.name) return { message: "Give the group a name.", fields: { name: ["Give the group a name."] } };
  if (!body.member_ids.length) return { message: "Choose at least one person.", fields: { member_ids: ["Choose at least one person."] } };
  let room: ChatRoom;
  try {
    room = (await crmApi<{ data: ChatRoom }>(id === null ? "/chat/rooms" : `/chat/rooms/${id}`, { method: id === null ? "POST" : "PATCH", body })).data;
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/chat", "layout");
  redirect(`/admin/chat/${room.id}`);
}

export async function leaveGroup(id: number): Promise<ChatActionState> {
  await requireUser("staff");
  if (!validId(id)) return { message: "Invalid group." };
  try {
    await crmApi(`/chat/rooms/${id}/leave`, { method: "POST" });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/chat", "layout");
  redirect("/admin/chat");
}

export async function deleteGroup(id: number, _: ChatActionState, data: FormData): Promise<ChatActionState> {
  await requireUser("staff");
  const confirmation = data.get("confirmation");
  if (!validId(id) || confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/chat/rooms/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/chat", "layout");
  redirect("/admin/chat");
}

export async function sendMessage(room: number, data: FormData): Promise<ChatMessageState> {
  await requireUser("staff");
  if (!validId(room)) return { message: "Invalid conversation." };
  const body = new FormData();
  const text = String(data.get("message") ?? "").trim();
  const file = data.get("file");
  const attached = file instanceof File && file.size > 0 ? file : null;
  if (!text && !attached) return { message: "Write a message or attach a file." };
  if (attached && attached.size > chatFileLimit) return { message: "Files can be up to 10 MB." };
  if (text) body.set("message", text);
  if (attached) body.set("file", attached);
  try {
    return { saved: true, sent: (await crmApi<{ data: ChatMessage }>(`/chat/rooms/${room}/messages`, { method: "POST", body })).data };
  } catch (error) {
    return failure(error);
  }
}

export async function editMessage(id: number, text: string): Promise<ChatMessageState> {
  await requireUser("staff");
  if (!validId(id)) return { message: "Invalid message." };
  try {
    return { saved: true, sent: (await crmApi<{ data: ChatMessage }>(`/chat/messages/${id}`, { method: "PATCH", body: { message: String(text).trim() || null } })).data };
  } catch (error) {
    return failure(error);
  }
}

export async function reactToMessage(id: number, emoji: string): Promise<ChatMessageState> {
  await requireUser("staff");
  if (!validId(id)) return { message: "Invalid message." };
  try {
    return { saved: true, sent: (await crmApi<{ data: ChatMessage }>(`/chat/messages/${id}/reaction`, { method: "POST", body: { emoji: String(emoji) } })).data };
  } catch (error) {
    return failure(error);
  }
}

export async function removeMessage(id: number, _: ChatActionState, data: FormData): Promise<ChatActionState> {
  await requireUser("staff");
  const confirmation = data.get("confirmation");
  if (!validId(id) || confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/chat/messages/${id}`, { method: "DELETE", body: { confirmation } });
    return { saved: true };
  } catch (error) {
    return failure(error);
  }
}

export async function markRead(room: number, message: number): Promise<void> {
  await requireUser("staff");
  if (!validId(room) || !validId(message)) return;
  await crmApi(`/chat/rooms/${room}/read`, { method: "POST", body: { message_id: message } }).catch(() => undefined);
}
