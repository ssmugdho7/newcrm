import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";
import { chatIdPattern } from "@/lib/chat";

const privateFile = { "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Streams a chat file to a member of its conversation: pictures open in the page, anything else downloads. */
export async function GET(_: Request, { params }: { params: Promise<{ message: string }> }) {
  const { message } = await params;
  if (!chatIdPattern.test(message)) return new Response("File unavailable.", { status: 404, headers: privateFile });
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return new Response("Sign in to open this file.", { status: 401, headers: privateFile });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response("File unavailable.", { status: 503, headers: privateFile });
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "application/octet-stream" });
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1/chat/messages/${message}/file`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) });
    if (!response.ok || response.body === null) {
      return new Response("File unavailable.", { status: [401, 403, 404].includes(response.status) ? response.status : 502, headers: privateFile });
    }
    const type = response.headers.get("Content-Type")?.split(";")[0].trim() ?? "";
    const disposition = response.headers.get("Content-Disposition") ?? "";
    if (imageTypes.includes(type)) {
      return new Response(response.body, { headers: { ...privateFile, "Content-Type": type, ...(/^inline(?:;|$)/i.test(disposition) ? { "Content-Disposition": disposition } : {}) } });
    }
    return new Response(response.body, { headers: { ...privateFile, "Content-Type": "application/octet-stream",
      "Content-Disposition": /^attachment(?:;|$)/i.test(disposition) ? disposition : 'attachment; filename="download"' } });
  } catch {
    return new Response("File unavailable.", { status: 503, headers: privateFile });
  }
}
