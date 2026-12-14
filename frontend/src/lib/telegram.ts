export type TelegramChat = { id: string; name: string };
export type TelegramEvent = { key: string; label: string; description: string; enabled: boolean };
export type TelegramSettings = { configured: boolean; chats: TelegramChat[]; events: TelegramEvent[] };
export type RecentChat = { id: string; name: string; type: string };

export const MAX_TELEGRAM_CHATS = 5;
