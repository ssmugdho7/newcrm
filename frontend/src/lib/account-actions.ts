"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ApiError, crmApi, requireAdmin, requireUser } from "./api";
import { permissions, type Area, type Permission } from "./crm";

export type AccountState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

function failure(error: unknown, fallback: string): AccountState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: "Check the highlighted fields and try again.", fields: error.fields };
    if (error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
    if (error.status === 403) return { message: "You don't have access to do that." };
  }
  return { message: fallback };
}

export async function requestPasswordReset(area: Area, _: AccountState, data: FormData): Promise<AccountState> {
  const email = text(data, "email").trim();
  if (!email) return { message: "Enter your email address." };
  try {
    await crmApi("/auth/forgot-password", { method: "POST", body: { email, area }, authenticated: false });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 422)) return failure(error, "We couldn't send the email right now. Try again.");
  }
  // Same answer whether or not the account exists.
  return { saved: true, message: "If that account exists, we sent a link to reset the password. Check your inbox." };
}

export async function resetPassword(area: Area, _: AccountState, data: FormData): Promise<AccountState> {
  const body = { token: text(data, "token"), email: text(data, "email"), password: text(data, "password"), password_confirmation: text(data, "password_confirmation") };
  if (body.password !== body.password_confirmation) return { message: "The two passwords don't match.", fields: { password_confirmation: ["The two passwords don't match."] } };
  try {
    await crmApi("/auth/reset-password", { method: "POST", body, authenticated: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422 && !Object.keys(error.fields ?? {}).length) {
      return { message: "This reset link is invalid or has expired. Request a new one." };
    }
    return failure(error, "We couldn't change the password. Try again.");
  }
  redirect(`${area === "staff" ? "/admin/sign-in" : "/sign-in"}?reset=1`);
}

export async function updateProfile(area: Area, _: AccountState, data: FormData): Promise<AccountState> {
  await requireUser(area);
  try {
    await crmApi("/auth/profile", { method: "PATCH", body: { name: text(data, "name").trim(), email_notifications: data.get("email_notifications") === "on" } });
  } catch (error) {
    return failure(error, "We couldn't save your profile. Try again.");
  }
  revalidatePath(area === "staff" ? "/admin" : "/portal", "layout");
  return { saved: true, message: "Profile saved." };
}

export async function changePassword(area: Area, _: AccountState, data: FormData): Promise<AccountState> {
  await requireUser(area);
  const body = { current_password: text(data, "current_password"), password: text(data, "password"), password_confirmation: text(data, "password_confirmation") };
  if (body.password !== body.password_confirmation) return { message: "The two new passwords don't match.", fields: { password_confirmation: ["The two passwords don't match."] } };
  try {
    await crmApi("/auth/password", { method: "PUT", body });
  } catch (error) {
    return failure(error, "We couldn't change your password. Try again.");
  }
  return { saved: true, message: "Password changed. Your other devices were signed out." };
}

function grants(data: FormData): Permission[] {
  return data.getAll("permissions").filter((value): value is Permission => typeof value === "string" && (permissions as readonly string[]).includes(value));
}

export async function inviteStaff(_: AccountState, data: FormData): Promise<AccountState> {
  await requireAdmin();
  const role = text(data, "role") === "admin" ? "admin" : "staff";
  try {
    await crmApi("/staff-members", { method: "POST", body: { name: text(data, "name").trim(), email: text(data, "email").trim(), role, permissions: role === "admin" ? [] : grants(data) } });
  } catch (error) {
    return failure(error, "We couldn't send the invite. Try again.");
  }
  revalidatePath("/admin/staff");
  return { saved: true, message: "Invite sent. They'll get an email to choose a password." };
}

export async function updateStaff(id: number, _: AccountState, data: FormData): Promise<AccountState> {
  await requireAdmin();
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This staff member is unavailable." };
  const role = text(data, "role") === "admin" ? "admin" : "staff";
  try {
    await crmApi(`/staff-members/${id}`, { method: "PATCH", body: { role, permissions: role === "admin" ? [] : grants(data), active: data.get("active") === "on" } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const first = Object.values(error.fields ?? {})[0]?.[0];
      return { message: first ?? "Check the highlighted fields and try again.", fields: error.fields };
    }
    return failure(error, "We couldn't save these changes. Try again.");
  }
  revalidatePath("/admin/staff");
  return { saved: true, message: "Saved." };
}

export async function resendInvite(id: number): Promise<AccountState> {
  await requireAdmin();
  try {
    await crmApi(`/staff-members/${id}/invite`, { method: "POST" });
  } catch (error) {
    return failure(error, "We couldn't send the email. Try again.");
  }
  return { saved: true, message: "Password link sent." };
}
