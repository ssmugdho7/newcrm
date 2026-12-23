import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { pdfUnavailable, proxyPdf } from "@/lib/pdf-proxy";

/** /agreement-pdf/staff/{id} for the staff workspace, /agreement-pdf/portal/{id} for the customer portal. ?view=1 opens it in the browser. */
export async function GET(request: Request, { params }: { params: Promise<{ area: string; id: string }> }) {
  const { area, id } = await params;
  if (!["staff", "portal"].includes(area) || !/^\d{1,15}$/.test(id)) return pdfUnavailable();
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return pdfUnavailable(401);
  return proxyPdf(area === "staff" ? `/agreements/${id}/pdf` : `/portal/agreements/${id}/pdf`, token, new URL(request.url).searchParams.get("view") === "1");
}
