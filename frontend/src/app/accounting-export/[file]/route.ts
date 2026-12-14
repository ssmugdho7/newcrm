import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";
import { exportFiles, isDay } from "@/lib/accounting";

const privateFile = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** QuickBooks exports, fetched through the signed-in session; the API checks the accounting grant. */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!(file in exportFiles)) return new Response("Not found.", { status: 404, headers: privateFile });
  const url = new URL(request.url);
  const from = isDay(url.searchParams.get("from") ?? undefined), to = isDay(url.searchParams.get("to") ?? undefined);
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return new Response("Sign in to export the books.", { status: 401, headers: privateFile });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response("Export unavailable.", { status: 503, headers: privateFile });
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "application/json" });
    await forwardClientIp(headers);
    const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value) as [string, string][]);
    const response = await fetch(new URL(`/api/v1/accounting/export/${file}?${query}`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (response.status === 422) {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      return new Response(body?.message ?? "Choose a shorter date range.", { status: 422, headers: { ...privateFile, "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (!response.ok || response.body === null) return new Response("Export unavailable.", { status: [401, 403].includes(response.status) ? response.status : 502, headers: privateFile });
    const extension = file.endsWith("iif") ? "iif" : "csv";
    const disposition = response.headers.get("Content-Disposition");
    return new Response(response.body, { headers: { ...privateFile, "Content-Type": extension === "iif" ? "text/plain; charset=utf-8" : "text/csv; charset=utf-8",
      "Content-Disposition": /^attachment; filename="[\w.-]+"$/i.test(disposition ?? "") ? disposition! : `attachment; filename="${file}.${extension}"` } });
  } catch {
    return new Response("Export unavailable.", { status: 503, headers: privateFile });
  }
}
