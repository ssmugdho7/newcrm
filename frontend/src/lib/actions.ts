"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ApiError, crmApi, sessionCookie, sessionSeconds } from "./api";
import { isLeadStatus, type Area, type User } from "./crm";
import { leadDetails } from "./lead-form";

type FormState = { message?: string; fields?: Record<string, string[]>; saved?: boolean };

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

function mutationError(error: unknown): FormState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect("/admin/sign-in");
    if (error.status === 403 || error.status === 404) return { message: "This lead is unavailable in your workspace." };
    if (error.status === 422) return { message: "Review the highlighted fields and try again.", fields: error.fields };
  }
  return { message: "The workspace could not save your changes. Please try again." };
}

export type SignInState = FormState & { twoFactor?: boolean };

const twoFactorCookie = "smart_choice_2fa";

async function startSession(session: { token: string; expires_in?: number; user: User }) {
  const jar = await cookies();
  if (jar.has(sessionCookie)) await crmApi("/auth/logout", { method: "POST" }).catch(() => undefined);
  jar.delete(twoFactorCookie);
  jar.set(sessionCookie, session.token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: session.expires_in ?? sessionSeconds,
  });
  redirect(session.user.role === "customer" ? "/portal" : "/admin");
}

export async function signIn(area: Area, _: SignInState, data: FormData): Promise<SignInState> {
  if (area !== "staff" && area !== "customer") return { message: "Choose a workspace and try again." };
  const email = field(data, "email").trim();
  const password = field(data, "password");
  if (!email || !password) return { message: "Enter your email and password." };
  const remember = data.get("remember") === "on";
  let session: { token: string; expires_in?: number; user: User } | { two_factor: true; challenge: string; expires_in: number };
  try {
    session = await crmApi("/auth/login", {
      method: "POST", body: { email, password, area, remember }, authenticated: false,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) return { message: "Too many sign-in attempts. Wait and try again." };
      if ([401, 403, 422].includes(error.status)) return { message: "We couldn't sign you in to this workspace. Check your email and password." };
    }
    return { message: "The sign-in service is currently unavailable. Please try again." };
  }
  if ("two_factor" in session) {
    // The encrypted challenge stays in an httpOnly cookie; the browser only ever sees the code form.
    (await cookies()).set(twoFactorCookie, session.challenge, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: session.expires_in,
    });
    return { twoFactor: true };
  }
  await startSession(session);
  return {};
}

export async function verifyTwoFactor(_: SignInState, data: FormData): Promise<SignInState> {
  const jar = await cookies();
  const challenge = jar.get(twoFactorCookie)?.value;
  if (!challenge) return { message: "This sign-in expired. Enter your email and password again." };
  const code = field(data, "code").replace(/\s+/g, "");
  const recovery = field(data, "recovery_code").trim();
  if (!code && !recovery) return { twoFactor: true, message: "Enter the 6-digit code from your authenticator app." };
  let session: { token: string; expires_in?: number; user: User };
  try {
    session = await crmApi("/auth/two-factor-challenge", {
      method: "POST", body: recovery ? { challenge, recovery_code: recovery } : { challenge, code }, authenticated: false,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) {
        jar.delete(twoFactorCookie);
        return { message: "This sign-in expired. Enter your email and password again." };
      }
      if (error.status === 429) return { twoFactor: true, message: "Too many codes tried. Wait a few minutes, then sign in again." };
      if (error.status === 422) return { twoFactor: true, message: recovery ? "That recovery code didn't work or was already used." : "That code didn't work. Check the time on your phone, or use a recovery code." };
    }
    return { twoFactor: true, message: "The sign-in service is currently unavailable. Please try again." };
  }
  await startSession(session);
  return {};
}

export async function cancelTwoFactor() {
  (await cookies()).delete(twoFactorCookie);
}

export async function signOut(area: Area) {
  try {
    await crmApi("/auth/logout", { method: "POST" });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  (await cookies()).delete(sessionCookie);
  redirect(area === "customer" ? "/sign-in" : "/admin/sign-in");
}

export async function createLead(_: FormState, data: FormData): Promise<FormState> {
  const { body: details, invalidValue } = leadDetails(data);
  if (invalidValue) return { message: "Review the highlighted fields and try again.", fields: { value_cents: ["Enter an amount in dollars, like 12500."] } };
  try {
    await crmApi("/leads", {
      method: "POST",
      body: {
        ...details,
        name: field(data, "name").trim(),
        status: field(data, "status"),
        source: field(data, "source"),
        assignee_ids: data.getAll("assignee_ids").map(Number),
      },
    });
  } catch (error) {
    return mutationError(error);
  }
  revalidatePath("/admin");
  revalidatePath("/admin/leads");
  redirect("/admin/leads?created=1");
}

export async function updateLeadStatus(id: number, _: FormState, data: FormData): Promise<FormState> {
  const status = field(data, "status");
  if (!Number.isSafeInteger(id) || id < 1 || !isLeadStatus(status)) return { message: "Choose a valid lead status." };
  try {
    await crmApi(`/leads/${id}`, { method: "PATCH", body: { status } });
  } catch (error) {
    return mutationError(error);
  }
  revalidatePath("/admin");
  revalidatePath("/admin/leads");
  return { saved: true };
}
