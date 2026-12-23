import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";
import { contractQuery, readFilters } from "@/lib/contract-list";

const privateFile = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const failed = (message: string, status: number) => new Response(message, { status, headers: { ...privateFile, "Content-Type": "text/plain; charset=utf-8" } });

/** The contracts list as a CSV file, with the filters in the address. The API checks who may see it. */
export async function GET(request: Request) {
  const filters = readFilters(Object.fromEntries(new URL(request.url).searchParams));
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return failed("Sign in to export the contracts.", 401);
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return failed("Export unavailable.", 503);
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "application/json" });
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1/contracts/export?${contractQuery(filters)}`, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (!response.ok || response.body === null) return failed("Export unavailable.", [401, 403, 429].includes(response.status) ? response.status : 502);
    const disposition = response.headers.get("Content-Disposition") ?? "";
    return new Response(response.body, { headers: { ...privateFile, "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": /^attachment; filename="[\w.-]+"$/i.test(disposition) ? disposition : 'attachment; filename="contracts.csv"' } });
  } catch { return failed("Export unavailable.", 503); }
}
