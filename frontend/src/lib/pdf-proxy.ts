import "server-only";
import { forwardClientIp } from "@/lib/api";

const privateDownload = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export const pdfUnavailable = (status = 404) => new Response("This PDF is unavailable.", { status, headers: privateDownload });

/** Streams a PDF from the API as a download, or `inline` to read it in the browser. The token, if any, stays on the server. */
export async function proxyPdf(path: string, token?: string, inline = false): Promise<Response> {
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return pdfUnavailable(503);
  try {
    const headers = new Headers({ Accept: "application/pdf" });
    if (token) headers.set("Authorization", `Bearer ${token}`);
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1${path}`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (!response.ok || response.body === null) return pdfUnavailable([401, 403, 404, 429].includes(response.status) ? response.status : 502);
    const given = response.headers.get("Content-Disposition") ?? "";
    const disposition = /^attachment; filename="[a-z0-9-]+\.pdf"$/.test(given) ? given : 'attachment; filename="document.pdf"';
    return new Response(response.body, {
      headers: {
        ...privateDownload,
        "Content-Type": "application/pdf",
        "Content-Disposition": inline ? disposition.replace("attachment", "inline") : disposition,
      },
    });
  } catch {
    return pdfUnavailable(503);
  }
}
