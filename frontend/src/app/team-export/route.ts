import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";
import { day } from "@/lib/team";

const privateFile = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** Payroll hours CSV, fetched through the signed-in session; the API checks the HR grant. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const from = day(url.searchParams.get("from") ?? undefined), to = day(url.searchParams.get("to") ?? undefined);
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return new Response("Sign in to export payroll.", { status: 401, headers: privateFile });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response("Export unavailable.", { status: 503, headers: privateFile });
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "text/csv" });
    await forwardClientIp(headers);
    const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value));
    const response = await fetch(new URL(`/api/v1/team/export?${query}`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });
    if (!response.ok || response.body === null) return new Response("Export unavailable.", { status: [401, 403, 422].includes(response.status) ? response.status : 502, headers: privateFile });
    const disposition = response.headers.get("Content-Disposition");
    return new Response(response.body, { headers: { ...privateFile, "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": /^attachment(?:;|$)/i.test(disposition ?? "") ? disposition! : 'attachment; filename="payroll.csv"' } });
  } catch {
    return new Response("Export unavailable.", { status: 503, headers: privateFile });
  }
}
