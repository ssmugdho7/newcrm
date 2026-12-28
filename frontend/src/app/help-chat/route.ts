import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";

const privateAnswer = { "Cache-Control": "private, no-store, no-transform", "X-Content-Type-Options": "nosniff" };
const problem = (status: number, message: string) => Response.json({ message }, { status, headers: privateAnswer });

const messages: Record<number, string> = {
  401: "Your sign-in has ended. Refresh the page and sign in again.",
  403: "Help is for staff accounts.",
  423: "Help is locked in this CRM. Refresh the page.",
  429: "That's a lot of questions at once. Wait a minute, then ask again.",
};

async function forward(path: string, init: { method: "GET" | "POST"; body?: string }, seconds: number) {
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return problem(503, "Help can't be reached right now. Try again in a minute.");
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return problem(401, messages[401]);
  const headers = new Headers({ Accept: "application/json", Authorization: `Bearer ${token}` });
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  await forwardClientIp(headers);
  try {
    const response = await fetch(new URL(`/api/v1${path}`, origin), { ...init, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(seconds * 1000) });
    if (response.ok && response.body) return new Response(response.body, { headers: { ...privateAnswer, "Content-Type": response.headers.get("Content-Type") ?? "application/json" } });
    if (response.status === 422) {
      const details = await response.json().catch(() => null) as { message?: unknown } | null;
      return problem(422, typeof details?.message === "string" ? details.message : "That question couldn't be sent. Start a new chat.");
    }
    return problem(response.status in messages ? response.status : 502, messages[response.status] ?? "Help can't be reached right now. Try again in a minute.");
  } catch {
    return problem(503, "Help can't be reached right now. Try again in a minute.");
  }
}

const sameOrigin = (request: Request) => ["same-origin", null].includes(request.headers.get("sec-fetch-site")); // Missing in older browsers.

/** Questions that fit the page the person is on. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return problem(403, messages[403]);
  const page = new URL(request.url).searchParams.get("page") ?? "/admin";
  return forward(`/help?page=${encodeURIComponent(page.slice(0, 300))}`, { method: "GET" }, 8);
}

/** Passes the answer on while it is being written. A Server Action would hold up the page until it was complete. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return problem(403, messages[403]);
  const body = await request.text();
  if (body.length > 150_000) return problem(422, "This chat has become too long. Start a new chat.");
  return forward("/help/ask", { method: "POST", body }, 28);
}
