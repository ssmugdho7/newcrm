import { intlLocale, type Locale } from "./i18n";

export type ChatMember = { id: number; name: string; active: boolean; last_read_id: number };
export type ChatRoom = { id: number; kind: "direct" | "group"; name: string; members: ChatMember[]; can_manage: boolean; can_send: boolean };
export type ChatRoomSummary = ChatRoom & { unread: number; last: { text: string; author: string | null; at: string } | null };
export type ChatMessage = {
  id: number; body: string | null; author: string; mine: boolean; at: string; edited: boolean; removed: boolean;
  file: { name: string; size: number; image: boolean } | null;
  reactions: { emoji: string; count: number; mine: boolean; names: string }[];
};
export type ChatSearchResult = { id: number; room_id: number; room: string; author: string; text: string; at: string };
export type ChatIndex = { data: ChatRoomSummary[]; people: { id: number; name: string }[]; results: ChatSearchResult[] };
export type ChatFeed = { data: ChatRoom; messages: ChatMessage[]; has_more: boolean };
export type ChatActionState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
export type ChatMessageState = ChatActionState & { sent?: ChatMessage };

export const chatReactions = ["👍", "❤️", "😂", "😮", "😢", "🎉"];
export const chatFileLimit = 10 * 1024 * 1024;
export const chatIdPattern = /^[1-9]\d{0,14}$/;

/** Fired in the browser after messages are read or sent, so the list and the top bar count catch up at once. */
export const chatChangedEvent = "crm-chat-changed";

const zone = "America/New_York";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const dayName = (locale: Locale) => new Intl.DateTimeFormat(intlLocale(locale), { timeZone: zone, weekday: "long", month: "long", day: "numeric", year: "numeric" });
export const chatDay = (iso: string) => dayKey.format(new Date(iso));
export const chatDayLabel = (iso: string, locale: Locale = "en") => dayName(locale).format(new Date(iso));

/** Splits text into plain parts and web links. Only http and https addresses become links. */
export function linkParts(text: string): { text: string; href?: string }[] {
  return text.split(/(https?:\/\/[^\s<>"]+)/g).filter(Boolean).flatMap((part) => {
    if (!/^https?:\/\//.test(part)) return [{ text: part }];
    const address = part.replace(/[.,;:!?)\]}'"]+$/, "");
    if (!URL.canParse(address)) return [{ text: part }];
    return [{ text: address, href: address }, ...(address.length < part.length ? [{ text: part.slice(address.length) }] : [])];
  });
}
