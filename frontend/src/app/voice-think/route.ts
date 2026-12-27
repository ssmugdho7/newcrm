import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";

const privateAnswer = { "Cache-Control": "private, no-store, no-transform", "X-Content-Type-Options": "nosniff" };
/** "No answer": the voice then manages with its own rules, so a problem here is never shown. */
const none = (status: number) => Response.json({ data: null }, { status, headers: privateAnswer });

async function forward(path: string, init: { method: "GET" | "POST"; body?: string }, seconds: number) {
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

const sameOrigin = (request: Request) => ["same-origin", null].includes(request.headers.get("sec-fetch-site")); // Missing in older browsers.

/** Whether an administrator has added a Claude key, and who works here: those names are written right. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return none(403);
  const [voice, staff] = await Promise.all([forward("/voice", { method: "GET" }, 8), forward("/staff", { method: "GET" }, 8)]);
  if (!voice.ok) return voice;
  const { data } = await voice.json() as { data: { ai: boolean } };
  const people = staff.ok ? (await staff.json() as { data: { name: string }[] }).data : [];
  return Response.json({ data: { ai: data.ai, names: people.map(({ name }) => name) } }, { headers: privateAnswer });
}

/** What was meant, when the voice's own rules are not sure. A Server Action would wait behind other actions of the page. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return none(403);
  const body = await request.text();
  return body.length > 60_000 ? none(422) : forward("/voice/think", { method: "POST", body }, 10);
}
