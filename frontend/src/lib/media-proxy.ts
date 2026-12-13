import "server-only";
import { forwardClientIp } from "@/lib/api";

const inlineTypes = ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"];

export const mediaUnavailable = (status = 404) => new Response("This file is unavailable.", { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

/**
 * Streams a media library file from the API. Only images and PDFs may show in the page, and only
 * when the API said so; everything else downloads. The token, if any, stays on the server.
 */
export async function proxyMedia(path: string, token: string | undefined, cache: string): Promise<Response> {
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return mediaUnavailable(503);
  try {
    const headers = new Headers({ Accept: "*/*" });
    if (token) headers.set("Authorization", `Bearer ${token}`);
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1${path}`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(60_000) });
    if (!response.ok || response.body === null) return mediaUnavailable([401, 403, 404, 429].includes(response.status) ? response.status : 502);
    const type = response.headers.get("Content-Type")?.split(";")[0].trim() ?? "";
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const inline = inlineTypes.includes(type) && disposition.startsWith("inline");
    const out = new Headers({
      "Content-Type": inline ? type : "application/octet-stream",
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": /^(inline|attachment); filename/.test(disposition) && !/[\r\n]/.test(disposition) ? disposition : "attachment",
    });
    if (inline && type !== "application/pdf") out.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    const length = response.headers.get("Content-Length");
    if (length && /^\d+$/.test(length)) out.set("Content-Length", length);
    return new Response(response.body, { headers: out });
  } catch {
    return mediaUnavailable(503);
  }
}
