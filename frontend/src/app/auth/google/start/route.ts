import { NextResponse, type NextRequest } from "next/server";
import { googleClientId, googleRedirectUri, googleStateCookie, newGoogleRequest } from "@/lib/google-auth";

export const dynamic = "force-dynamic";

/** Sends the browser to Google with a one-time state and a PKCE challenge kept in an httpOnly cookie. */
export async function GET(request: NextRequest) {
  const area = request.nextUrl.searchParams.get("area") === "customer" ? "customer" : "staff";
  const signIn = new URL(area === "staff" ? "/admin/sign-in" : "/sign-in", request.url);
  const clientId = await googleClientId();
  if (!clientId) return NextResponse.redirect(signIn);

  const { state, verifier, challenge } = newGoogleRequest();
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(request.url),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();

  const response = NextResponse.redirect(google);
  response.cookies.set(googleStateCookie, JSON.stringify({ state, verifier, area, remember: request.nextUrl.searchParams.get("remember") === "1" }), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/auth/google", maxAge: 600,
  });
  return response;
}
