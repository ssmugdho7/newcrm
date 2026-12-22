"use server";

import { ApiError, crmApi, requirePermission } from "./api";

type Subject = { type: "lead" | "customer"; id: number };
export type PhoneColleague = { id: number; name: string; phone: string; display: string };

/** Colleagues with a direct line. An empty list only hides the shortcuts, so a failed load isn't an error here. */
export async function phoneColleagues(): Promise<PhoneColleague[] | null> {
  await requirePermission("phone.use");
  return crmApi<{ data: PhoneColleague[] }>("/phone/staff").then((result) => result.data).catch(() => null);
}
export async function browserPhoneToken(): Promise<{ token: string } | { error: string }> {
  await requirePermission("phone.use");
  try {
    return (await crmApi<{ data: { token: string } }>("/phone/browser-token", { method: "POST" })).data;
  } catch (error) {
    return { error: error instanceof ApiError && error.status === 409 ? "Browser calling is being set up. Please try again shortly." : "Could not connect your browser phone. Sign in again or try again." };
  }
}
export async function prepareBrowserCall(phone: string, subject: Subject | null): Promise<{ id: number } | { error: string }> {
  await requirePermission("phone.use");
  if (subject && (!(subject.type === "lead" || subject.type === "customer") || !Number.isSafeInteger(subject.id) || subject.id < 1)) return { error: "That record is not available." };
  try {
    return (await crmApi<{ data: { id: number } }>("/phone/calls", { method: "POST", body: { phone, browser: true, ...(subject ? { subject_type: subject.type, subject_id: subject.id } : {}) } })).data;
  } catch (error) {
    return { error: error instanceof ApiError && error.status === 422 ? Object.values(error.fields).flat()[0] ?? "Check the phone number." : "The call could not start. Check your connection and try again." };
  }
}
