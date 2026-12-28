"use server";

import { redirect } from "@/platform/navigation";
import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, getT, requireAdmin, requireUser } from "./api";
import type { Locale, T } from "./i18n";
import { translatorFor } from "./api";
import { permissions, type Area, type Permission } from "./crm";

export type AccountState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

/** The language picked on a form, or undefined when the form has no such choice. */
const chosenLocale = (data: FormData): Locale | undefined => {
  const value = text(data, "locale");
  return value === "es" || value === "en" ? value : undefined;
};

function failure(error: unknown, fallback: string, t?: T): AccountState {
  const say = t ?? ((text: string) => text);
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: say("Check the highlighted fields and try again."), fields: error.fields };
    if (error.status === 429) return { message: say("Too many attempts. Wait a minute and try again.") };
    if (error.status === 403) return { message: say("You don't have access to do that.") };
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
  const t = await getT();
  const locale = chosenLocale(data);
  try {
    await crmApi("/auth/profile", { method: "PATCH", body: { name: text(data, "name").trim(), email_notifications: data.get("email_notifications") === "on", ...(locale ? { locale } : {}) } });
  } catch (error) {
    return failure(error, t("We couldn't save your profile. Try again."), t);
  }
  revalidatePath(area === "staff" ? "/admin" : "/portal", "layout");
  return { saved: true, message: (await translatorFor(locale ?? t.locale))("Profile saved.") };
}

export async function changePassword(area: Area, _: AccountState, data: FormData): Promise<AccountState> {
  await requireUser(area);
  const t = await getT();
  const body = { current_password: text(data, "current_password"), password: text(data, "password"), password_confirmation: text(data, "password_confirmation") };
  if (body.password !== body.password_confirmation) return { message: t("The two new passwords don't match."), fields: { password_confirmation: [t("The two passwords don't match.")] } };
  try {
    await crmApi("/auth/password", { method: "PUT", body });
  } catch (error) {
    return failure(error, t("We couldn't change your password. Try again."), t);
  }
  return { saved: true, message: t("Password changed. Your other devices were signed out.") };
}

function grants(data: FormData): Permission[] {
  return data.getAll("permissions").filter((value): value is Permission => typeof value === "string" && (permissions as readonly string[]).includes(value));
}

export async function inviteStaff(_: AccountState, data: FormData): Promise<AccountState> {
  await requireAdmin();
  const role = text(data, "role") === "admin" ? "admin" : "staff";
  try {
    await crmApi("/staff-members", { method: "POST", body: { name: text(data, "name").trim(), email: text(data, "email").trim(), role, locale: chosenLocale(data) ?? "en", permissions: role === "admin" ? [] : grants(data) } });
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
    const email = text(data, "email").trim();
    await crmApi(`/staff-members/${id}`, { method: "PATCH", body: { role, permissions: role === "admin" ? [] : grants(data), active: data.get("active") === "on", locale: chosenLocale(data), ...(email ? { email } : {}) } });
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

export type TwoFactorState = AccountState & { secret?: string; qrSvg?: string; uri?: string; recoveryCodes?: string[]; enabled?: boolean };

function twoFactorFailure(error: unknown, fallback: string): TwoFactorState {
  if (error instanceof ApiError && error.status === 409) return { message: "Two-step sign-in changed in another tab. Reload the page." };
  if (error instanceof ApiError && error.status === 422) {
    const first = Object.values(error.fields ?? {})[0]?.[0];
    return { message: first ?? "Check the field and try again.", fields: error.fields };
  }
  return failure(error, fallback);
}

export async function startTwoFactor(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  await requireUser("staff");
  try {
    const { data: setup } = await crmApi<{ data: { secret: string; otpauth_uri: string } }>("/auth/two-factor", { method: "POST", body: { current_password: text(data, "current_password") } });
    const QRCode = await import("qrcode");
    const qrSvg = await QRCode.toString(setup.otpauth_uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    return { secret: setup.secret, uri: setup.otpauth_uri, qrSvg };
  } catch (error) {
    return twoFactorFailure(error, "We couldn't start setup. Try again.");
  }
}

export async function confirmTwoFactor(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  await requireUser("staff");
  try {
    const { data: result } = await crmApi<{ data: { recovery_codes: string[] } }>("/auth/two-factor/confirm", { method: "POST", body: { code: text(data, "code").replace(/\s+/g, "") } });
    return { saved: true, enabled: true, recoveryCodes: result.recovery_codes, message: "Two-step sign-in is on. Your other devices were signed out." };
  } catch (error) {
    return twoFactorFailure(error, "We couldn't check that code. Try again.");
  }
}

export async function newRecoveryCodes(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  await requireUser("staff");
  try {
    const { data: result } = await crmApi<{ data: { recovery_codes: string[] } }>("/auth/two-factor/recovery-codes", { method: "POST", body: { current_password: text(data, "current_password") } });
    return { saved: true, enabled: true, recoveryCodes: result.recovery_codes, message: "New recovery codes are ready. The old ones no longer work." };
  } catch (error) {
    return twoFactorFailure(error, "We couldn't make new codes. Try again.");
  }
}

export async function disableTwoFactor(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  await requireUser("staff");
  try {
    await crmApi("/auth/two-factor", { method: "DELETE", body: { current_password: text(data, "current_password") } });
  } catch (error) {
    return twoFactorFailure(error, "We couldn't turn it off. Try again.");
  }
  return { saved: true, enabled: false, message: "Two-step sign-in is off." };
}

export async function resetStaffTwoFactor(id: number, _: AccountState, data: FormData): Promise<AccountState> {
  await requireAdmin();
  if (text(data, "confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  try {
    await crmApi(`/staff-members/${id}/two-factor`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "Turn off your own two-step sign-in from your profile." };
    return failure(error, "We couldn't reset it. Try again.");
  }
  revalidatePath("/admin/staff");
  return { saved: true, message: "Two-step sign-in was reset. They were signed out and can set it up again." };
}
