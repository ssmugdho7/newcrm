import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { crmApi } from "./api";

export const googleStateCookie = "smart_choice_google";

/**
 * The OAuth client id, from the frontend's own settings or, when it was set up on the Add-ons page, from the API.
 * Google sign-in shows only when there is one (the secret lives in the API).
 */
export async function googleClientId(): Promise<string | null> {
  if (process.env.GOOGLE_CLIENT_ID) return process.env.GOOGLE_CLIENT_ID;
  return crmApi<{ data: { client_id: string | null } }>("/public/google-sign-in", { authenticated: false })
    .then((response) => response.data.client_id).catch(() => null);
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
