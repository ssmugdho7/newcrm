import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { pdfUnavailable, proxyPdf } from "@/lib/pdf-proxy";

/** /document-pdf/staff/{id} for the staff workspace, /document-pdf/portal/{id} for the customer portal. */
export async function GET(_: Request, { params }: { params: Promise<{ area: string; id: string }> }) {
  const { area, id } = await params;
  if (!["staff", "portal"].includes(area) || !/^\d{1,15}$/.test(id)) return pdfUnavailable();
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return pdfUnavailable(401);
  return proxyPdf(area === "staff" ? `/sales/documents/${id}/pdf` : `/portal/documents/${id}/pdf`, token);
}
