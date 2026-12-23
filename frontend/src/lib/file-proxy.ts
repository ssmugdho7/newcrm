import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";

const privateDownload = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export const fileUnavailable = (status = 404) => new Response("File unavailable.", { status, headers: privateDownload });

/** A private file from the API, always as a download. `signedIn` sends this person's session along; the customer's link needs none. */
export async function proxyFile(path: string, signedIn: boolean) {
  const token = signedIn ? (await cookies()).get(sessionCookie)?.value : null;
  if (signedIn && !token) return new Response("Sign in to download a file.", { status: 401, headers: privateDownload });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return fileUnavailable(503);
  try {
    const headers = new Headers({ Accept: "application/octet-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) });
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1${path}`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) });
    if (!response.ok || response.body === null) return fileUnavailable([401, 403, 404, 429].includes(response.status) ? response.status : 502);
    const disposition = response.headers.get("Content-Disposition") ?? "";
    return new Response(response.body, { headers: { ...privateDownload, "Content-Type": "application/octet-stream", "Content-Disposition": /^attachment(?:;|$)/i.test(disposition) ? disposition : 'attachment; filename="download"' } });
  } catch { return fileUnavailable(503); }
}
