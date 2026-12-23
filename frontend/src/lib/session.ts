import "server-only";
import { cookies } from "next/headers";
import { crmApi, sessionCookie, sessionSeconds, visitCookie } from "./api";

/** Holds the encrypted two-step challenge between the password (or Google) step and the code step. */
export const twoFactorCookie = "smart_choice_2fa";

export type SessionResponse = { token: string; expires_in?: number; user: { role: string } };
export type TwoFactorResponse = { two_factor: true; challenge: string; expires_in: number };

const rememberSeconds = 30 * 24 * 60 * 60;
const secure = () => process.env.NODE_ENV === "production";

export async function storeSession(session: SessionResponse) {
  const jar = await cookies();
  if (jar.has(sessionCookie)) await crmApi("/auth/logout", { method: "POST" }).catch(() => undefined);
  jar.delete(twoFactorCookie);
  jar.delete(visitCookie);
  jar.set(sessionCookie, session.token, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: session.expires_in ?? sessionSeconds });
}

export async function storeTwoFactorChallenge(pending: TwoFactorResponse) {
  // Lax, not strict: after Google sign-in the browser arrives here from a cross-site redirect.
  (await cookies()).set(twoFactorCookie, pending.challenge, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: pending.expires_in });
}

/**
 * An administrator looks at the portal as a contact. Their own session waits in a second cookie that only this server
 * reads; the API ends it at its usual time, whatever the cookie says.
 */
export async function startPortalVisit(visit: { token: string; expires_in: number }, back: string) {
  const jar = await cookies();
  const own = jar.get(sessionCookie)?.value;
  if (!own) return;
  const options = { httpOnly: true, secure: secure(), sameSite: "lax", path: "/" } as const;
  jar.set(visitCookie, JSON.stringify({ token: own, back }), { ...options, maxAge: rememberSeconds });
  jar.set(sessionCookie, visit.token, { ...options, maxAge: visit.expires_in });
}

/** Gives the administrator their own session back, and says which page they came from. */
export async function endPortalVisit(): Promise<string> {
  const jar = await cookies();
  let kept: { token?: unknown; back?: unknown } = {};
  try { kept = JSON.parse(jar.get(visitCookie)?.value ?? "{}"); } catch { /* not ours */ }
  jar.delete(visitCookie);
  if (typeof kept.token !== "string") { jar.delete(sessionCookie); return "/admin/sign-in"; }
  jar.set(sessionCookie, kept.token, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: rememberSeconds });
  return typeof kept.back === "string" && /^\/admin\/customers\/\d{1,15}$/.test(kept.back) ? kept.back : "/admin";
}
