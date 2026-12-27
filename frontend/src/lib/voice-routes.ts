import "server-only";
import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";

/** For the route handlers of the voice: their answers are for one person, and never kept. */
export const privateAnswer = { "Cache-Control": "private, no-store, no-transform", "X-Content-Type-Options": "nosniff" };
/** "No answer": the voice then manages with its own rules, so a problem here is never shown. */
export const none = (status: number) => Response.json({ data: null }, { status, headers: privateAnswer });

/** Asks the API as the person who is signed in. */
export async function forward(path: string, init: { method: "GET" | "POST"; body?: string }, seconds: number) {
  const origin = process.env.CRM_API_ORIGIN;
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!origin || !token) return none(origin ? 401 : 503);
  const headers = new Headers({ Accept: "application/json", Authorization: `Bearer ${token}` });
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  await forwardClientIp(headers);
  try {
    const response = await fetch(new URL(`/api/v1${path}`, origin), { ...init, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(seconds * 1000) });
    return response.ok ? Response.json(await response.json(), { headers: privateAnswer }) : none(response.status);
  } catch {
    return none(503);
  }
}

export const sameOrigin = (request: Request) => ["same-origin", null].includes(request.headers.get("sec-fetch-site")); // Missing in older browsers.
