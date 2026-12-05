import "server-only";
import { cookies } from "next/headers";
import { crmApi, sessionCookie, sessionSeconds } from "./api";

/** Holds the encrypted two-step challenge between the password (or Google) step and the code step. */
export const twoFactorCookie = "smart_choice_2fa";

export type SessionResponse = { token: string; expires_in?: number; user: { role: string } };
export type TwoFactorResponse = { two_factor: true; challenge: string; expires_in: number };

const secure = () => process.env.NODE_ENV === "production";

export async function storeSession(session: SessionResponse) {
  const jar = await cookies();
  if (jar.has(sessionCookie)) await crmApi("/auth/logout", { method: "POST" }).catch(() => undefined);
  jar.delete(twoFactorCookie);
  jar.set(sessionCookie, session.token, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: session.expires_in ?? sessionSeconds });
}

export async function storeTwoFactorChallenge(pending: TwoFactorResponse) {
  // Lax, not strict: after Google sign-in the browser arrives here from a cross-site redirect.
  (await cookies()).set(twoFactorCookie, pending.challenge, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: pending.expires_in });
}
