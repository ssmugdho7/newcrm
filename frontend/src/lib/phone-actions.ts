"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireAdmin, requirePermission, requireUser } from "./api";

export type PhoneState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; stamp?: number };
type Subject = { type: "lead" | "customer"; id: number };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const validSubject = (subject: Subject | null): subject is Subject =>
  subject !== null && (subject.type === "lead" || subject.type === "customer") && Number.isSafeInteger(subject.id) && subject.id > 0;
const subjectPath = (subject: Subject) => `/admin/${subject.type === "lead" ? "leads" : "customers"}/${subject.id}`;

function failure(error: unknown, fallback: string): PhoneState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: "Phone and texting are off until the Twilio account is set up. Ask an administrator." };
    if (error.status === 403) return { message: "You don't have the phone grant. Ask an administrator." };
    if (error.status === 404) return { message: "That record isn't available. Reload the page." };
    if (error.status === 429) return { message: "Too many in a minute. Wait a moment and try again." };
  }
  return { message: fallback };
}

export async function sendText(phone: string, subject: Subject | null, _: PhoneState, data: FormData): Promise<PhoneState> {
  await requirePermission("phone.use");
  const body = text(data, "body");
  if (!body) return { message: "Write the text first.", fields: { body: ["Write the text first."] } };
  if (subject !== null && !validSubject(subject)) return { message: "That record isn't available." };
  const to = phone || text(data, "phone");
  try {
    await crmApi("/phone/texts", { method: "POST", body: { phone: to, body, ...(subject ? { subject_type: subject.type, subject_id: subject.id } : {}) } });
  } catch (error) {
    return failure(error, "The text wasn't sent. Try again.");
  }
  revalidatePath("/admin/phone");
  if (subject) revalidatePath(subjectPath(subject));
  return { saved: true, stamp: Date.now() };
}

export async function placeCall(phone: string, subject: Subject | null): Promise<PhoneState> {
  await requirePermission("phone.use");
  if (subject !== null && !validSubject(subject)) return { message: "That record isn't available." };
  try {
    await crmApi("/phone/calls", { method: "POST", body: { phone, ...(subject ? { subject_type: subject.type, subject_id: subject.id } : {}) } });
  } catch (error) {
    return failure(error, "The call didn't start. Try again.");
  }
  revalidatePath("/admin/phone");
  if (subject) revalidatePath(subjectPath(subject));
  return { saved: true, message: "Your phone will ring. Answer it and the CRM connects the customer." };
}

export async function saveCallResult(callId: number, _: PhoneState, data: FormData): Promise<PhoneState> {
  await requireUser("staff");
  if (!Number.isSafeInteger(callId) || callId < 1) return { message: "That call isn't available." };
  try {
    await crmApi(`/phone/calls/${callId}`, { method: "PATCH", body: { disposition: text(data, "disposition") || null, notes: text(data, "notes") || null } });
  } catch (error) {
    return failure(error, "That didn't save. Try again.");
  }
  revalidatePath("/admin/phone");
  return { saved: true, message: "Saved.", stamp: Date.now() };
}

export async function saveMyPhone(_: PhoneState, data: FormData): Promise<PhoneState> {
  await requireUser("staff");
  try {
    await crmApi("/phone/my-phone", { method: "PUT", body: { call_phone: text(data, "call_phone") || null } });
  } catch (error) {
    return failure(error, "That didn't save. Try again.");
  }
  revalidatePath("/admin/phone");
  return { saved: true, message: "Your number is saved.", stamp: Date.now() };
}

export async function savePhoneSettings(triggers: string[], _: PhoneState, data: FormData): Promise<PhoneState> {
  await requireAdmin();
  const seconds = Number(text(data, "ring_seconds"));
  const texts = Object.fromEntries(triggers.filter((key) => /^[a-z_]{1,40}$/.test(key)).map((key) => [key, { enabled: data.get(`text_${key}_enabled`) === "on", body: text(data, `text_${key}_body`) }]));
  try {
    await crmApi("/phone/settings", {
      method: "PUT", body: {
        ring_user_ids: data.getAll("ring_user_ids").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0),
        greeting: text(data, "greeting"), ring_seconds: Number.isFinite(seconds) ? seconds : 25,
        voicemail: data.get("voicemail") === "on", voicemail_prompt: text(data, "voicemail_prompt"), record_calls: data.get("record_calls") === "on",
        dispositions: text(data, "dispositions").split("\n").map((line) => line.trim()).filter(Boolean),
        texts,
        direct_numbers: Object.fromEntries([...data.keys()].filter((key) => /^direct_\d{1,10}$/.test(key)).map((key) => [key.slice(7), text(data, key)])),
      },
    });
  } catch (error) {
    return failure(error, "The settings didn't save. Try again.");
  }
  revalidatePath("/admin/phone", "layout");
  return { saved: true, message: "Phone settings saved.", stamp: Date.now() };
}
