import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ApiError, crmApi } from "@/lib/api";
import { googleRedirectUri, googleStateCookie } from "@/lib/google-auth";
import { storeSession, storeTwoFactorChallenge, type SessionResponse, type TwoFactorResponse } from "@/lib/session";

export const dynamic = "force-dynamic";

type Pending = { state: string; verifier: string; area: "staff" | "customer"; remember: boolean };

function readPending(raw: string | undefined): Pending | null {
  try {
    const value = JSON.parse(raw ?? "") as Partial<Pending>;
    if (typeof value.state !== "string" || typeof value.verifier !== "string" || (value.area !== "staff" && value.area !== "customer")) return null;
    return { state: value.state, verifier: value.verifier, area: value.area, remember: value.remember === true };
  } catch {
    return null;
  }
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Google sends the browser back here. The API exchanges the code; this only checks state and stores the session. */
export async function GET(request: NextRequest) {
  const pending = readPending(request.cookies.get(googleStateCookie)?.value);
  const params = request.nextUrl.searchParams;
  const signIn = (area: "staff" | "customer", query: string) => new URL(`${area === "staff" ? "/admin/sign-in" : "/sign-in"}?${query}`, request.url);
  const done = (url: URL) => {
    const response = NextResponse.redirect(url);
    response.cookies.delete({ name: googleStateCookie, path: "/auth/google" });
    return response;
  };

  const area = pending?.area ?? "staff";
  const code = params.get("code");
  if (!pending || !code || !same(params.get("state") ?? "", pending.state)) return done(signIn(area, "google=failed"));

  let result: SessionResponse | TwoFactorResponse;
  try {
    result = await crmApi("/auth/google", {
      method: "POST", authenticated: false,
      body: { code, code_verifier: pending.verifier, redirect_uri: googleRedirectUri(request.url), area, remember: pending.remember },
    });
  } catch (error) {
    return done(signIn(area, error instanceof ApiError && error.status === 401 ? "google=no-account" : "google=failed"));
  }

  if ("two_factor" in result) {
    await storeTwoFactorChallenge(result);
    return done(signIn(area, "two_step=1"));
  }
  await storeSession(result);
  return done(new URL(result.user.role === "customer" ? "/portal" : "/admin", request.url));
}
