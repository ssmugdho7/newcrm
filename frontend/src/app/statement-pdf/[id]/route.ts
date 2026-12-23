import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { pdfUnavailable, proxyPdf } from "@/lib/pdf-proxy";
import { todayInNewYork } from "@/lib/sales";
import { statementRange } from "@/lib/statements";

/** A customer's account statement as a PDF, for staff. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return pdfUnavailable();
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return pdfUnavailable(401);
  const search = new URL(request.url).searchParams;
  const range = statementRange({ from: search.get("from") ?? undefined, to: search.get("to") ?? undefined }, todayInNewYork());
  return proxyPdf(`/customers/${id}/statement/pdf?${new URLSearchParams(range)}`, token, search.get("view") === "1");
}
