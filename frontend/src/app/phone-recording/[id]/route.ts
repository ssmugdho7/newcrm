import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";

const privateFile = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** A call recording or voicemail, streamed through the signed-in session; the API checks who may hear it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new Response("Not found.", { status: 404, headers: privateFile });
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return new Response("Sign in to play recordings.", { status: 401, headers: privateFile });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response("Recording unavailable.", { status: 503, headers: privateFile });
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "audio/mpeg" });
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1/phone/calls/${id}/recording`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (!response.ok || response.body === null) return new Response("Recording unavailable.", { status: [401, 403, 404].includes(response.status) ? response.status : 502, headers: privateFile });
    return new Response(response.body, { headers: { ...privateFile, "Content-Type": "audio/mpeg", "Content-Disposition": `inline; filename="call-${id}.mp3"` } });
  } catch {
    return new Response("Recording unavailable.", { status: 503, headers: privateFile });
  }
}
