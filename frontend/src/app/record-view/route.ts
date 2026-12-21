import { crmApi } from "@/lib/api";
import type { User } from "@/lib/crm";

const headers = { "Cache-Control": "private, no-store" };
const kinds = ["invoice", "estimate", "credit_note", "contract", "proposal"];

/** The customer's document page reports that it was opened. Staff checking the customer's link don't count. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204, headers });
  const site = request.headers.get("sec-fetch-site"); // Missing in older browsers.
  if (site !== null && site !== "same-origin") return new Response(null, { status: 403, headers });
  const input = await request.json().catch(() => null) as { kind?: unknown; id?: unknown; hash?: unknown } | null;
  const { kind, id, hash } = input ?? {};
  if (typeof kind !== "string" || !kinds.includes(kind) || typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 422, headers });
  if (hash !== undefined && (typeof hash !== "string" || !/^[A-Za-z0-9]{8,64}$/.test(hash))) return new Response(null, { status: 422, headers });
  const viewer = await crmApi<{ data: User }>("/auth/me").then((result) => result.data).catch(() => null);
  if (viewer && viewer.role !== "customer") return done;
  await crmApi(hash ? `/public/record-views/${kind}/${id}/${hash}` : `/portal/record-views/${kind}/${id}`, { method: "POST", authenticated: !hash }).catch(() => undefined);
  return done;
}
