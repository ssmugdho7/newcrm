"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireAdmin } from "./api";
import { MAX_TELEGRAM_CHATS, type RecentChat } from "./telegram";

export type TelegramState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; chats?: RecentChat[] };

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value.trim() : "");

function failure(error: unknown, fallback: string): TelegramState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: "Telegram is off until the bot token is set in the server settings." };
    if (error.status === 429) return { message: "Too many tries in a minute. Wait a moment and try again." };
  }
  return { message: fallback };
}

export async function saveTelegramSettings(eventKeys: string[], _: TelegramState, data: FormData): Promise<TelegramState> {
  await requireAdmin();
  const ids = data.getAll("chat_id").map(text);
  const names = data.getAll("chat_name").map(text);
  const chats = ids.map((id, index) => ({ id, name: names[index] ?? "" })).filter((chat) => chat.id !== "").slice(0, MAX_TELEGRAM_CHATS);
  const chosen = new Set(data.getAll("events").map(text));
  const events = Object.fromEntries(eventKeys.filter((key) => /^[a-z_]{1,40}$/.test(key)).map((key) => [key, chosen.has(key)]));
  try {
    await crmApi("/telegram/settings", { method: "PUT", body: { chats, events } });
  } catch (error) {
    return failure(error, "The settings didn't save. Try again.");
  }
  revalidatePath("/admin/telegram");
  return { saved: true, message: "Telegram alerts saved." };
}

export async function sendTelegramTest(_: TelegramState, data: FormData): Promise<TelegramState> {
  await requireAdmin();
  const chat = text(data.get("test_chat_id"));
  if (!chat) return { message: "Choose a chat to test." };
  try {
    await crmApi("/telegram/test", { method: "POST", body: { chat_id: chat } });
  } catch (error) {
    return failure(error, "The test didn't send. Try again.");
  }
  return { saved: true, message: "Test sent. Check the chat in Telegram." };
}

export async function findTelegramChats(): Promise<TelegramState> {
  await requireAdmin();
  try {
    const { data } = await crmApi<{ data: RecentChat[] }>("/telegram/recent-chats");
    return data.length ? { saved: true, chats: data }
      : { saved: true, chats: [], message: "No chats found. Send the bot a message (or add it to the group and post there), then look again." };
  } catch (error) {
    return failure(error, "Telegram couldn't be reached. Try again.");
  }
}
