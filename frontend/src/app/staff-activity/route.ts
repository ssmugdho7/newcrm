import { crmApi } from "@/lib/api";

const headers = { "Cache-Control": "private, no-store" };

/** About once a minute the open staff workspace says whether its person is using it. */
export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site"); // Missing in older browsers.
  if (site !== null && site !== "same-origin") return new Response(null, { status: 403, headers });
  const input = await request.json().catch(() => null) as { active?: unknown } | null;
  if (typeof input?.active !== "boolean") return new Response(null, { status: 422, headers });
  await crmApi("/staff-activity", { method: "POST", body: { active: input.active } }).catch(() => undefined);
  return new Response(null, { status: 204, headers });
}
