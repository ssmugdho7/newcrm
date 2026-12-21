import type { Ref } from "./follow-up";

/** Calling and texting through the business number (Twilio). Off until the server has Twilio keys. */
export type PhoneOverview = { enabled: boolean; number: string | null; can_use: boolean; browser_enabled?: boolean; call_phone: string | null; unread: number; dispositions: string[] };
export type PhoneSubject = { type: "lead" | "customer"; id: number; name: string; url: string };
export type TextMessage = {
  id: number; direction: "outbound" | "inbound"; phone: string; body: string; status: string; error: string | null; trigger: string;
  by: Ref | null; read: boolean; created_at: string | null;
};
export type Conversation = { phone: string; display: string; unread: number; subject: PhoneSubject | null; last: TextMessage };
export type TextThread = { data: TextMessage[]; meta: { phone: string | null; display: string | null; subject: PhoneSubject | null; opted_out: boolean; can_send: boolean } };
export type PhoneCall = {
  id: number; direction: "outbound" | "inbound"; outcome: string; status: string | null; phone: string | null; display: string | null; disposition: string | null;
  notes: string | null; duration_seconds: number | null; has_recording: boolean; recording_seconds: number | null; called_at: string; by: Ref | null; subject: PhoneSubject | null;
};
export type PhoneTrigger = { key: string; label: string; description: string; body: string; fields: string[] };
export type PhoneSettings = {
  enabled: boolean; number: string | null; webhooks: { sms: string; voice: string };
  ring_user_ids: number[]; greeting: string; ring_seconds: number; voicemail: boolean; voicemail_prompt: string; record_calls: boolean;
  dispositions: string[]; texts: Record<string, { enabled: boolean; body: string }>; triggers: PhoneTrigger[];
  staff: { id: number; name: string; has_phone: boolean; direct_number: string | null }[];
};

export const textStatus: Record<string, string> = {
  queued: "Sending", sending: "Sending", sent: "Sent", delivered: "Delivered", undelivered: "Not delivered", failed: "Failed", received: "Received",
};
export const triggerLabel: Record<string, string> = {
  manual: "", appointment_reminder: "Automatic: appointment reminder", estimate_sent: "Automatic: estimate", invoice_sent: "Automatic: invoice",
  invoice_overdue: "Automatic: overdue reminder", payment_received: "Automatic: payment thank-you", contract_sent: "Automatic: contract or proposal",
};

/** "1:05" from seconds. */
export function clock(seconds: number | null | undefined) {
  if (!seconds) return "";
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Only E.164 numbers go into links (?phone=+1555…), so a URL can't carry anything else. */
export const phoneParam = (value: string | undefined) => typeof value === "string" && /^\+\d{8,15}$/.test(value) ? value : null;

/** Same rules as the API: 10 US digits or +country number, to E.164; null when it isn't one. */
export function toE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\s*(?:x|ext\.?|extension)\s*\d+\s*$/i, "");
  const digits = trimmed.replace(/\D+/g, "");
  if (trimmed.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function displayPhone(e164: string) {
  const match = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : e164;
}
