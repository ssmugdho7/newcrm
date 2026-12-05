import "server-only";
import { createHash, randomBytes } from "node:crypto";

export const googleStateCookie = "smart_choice_google";

/** Google sign-in shows only when the frontend knows the OAuth client id (the secret lives in the API). */
export function googleEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID);
}

/** Must equal the API's CRM_FRONTEND_URL + /auth/google/callback and the URI registered with Google. */
export function googleRedirectUri(requestUrl: string) {
  const base = process.env.CRM_SITE_URL || new URL(requestUrl).origin;
  return `${base.replace(/\/+$/, "")}/auth/google/callback`;
}

const base64url = (bytes: Buffer) => bytes.toString("base64url");

export function newGoogleRequest() {
  const state = base64url(randomBytes(24));
  const verifier = base64url(randomBytes(48));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { state, verifier, challenge };
}
