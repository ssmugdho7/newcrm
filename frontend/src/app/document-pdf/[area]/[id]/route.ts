import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { pdfUnavailable, proxyPdf } from "@/lib/pdf-proxy";

const paths: Record<string, (id: string) => string> = {
  staff: (id) => `/sales/documents/${id}/pdf`, portal: (id) => `/portal/documents/${id}/pdf`, receipt: (id) => `/sales/payments/${id}/pdf`,
};

/** /document-pdf/staff/{id} for the staff workspace, /portal/{id} for the customer portal, /receipt/{payment} for one payment. */
export async function GET(request: Request, { params }: { params: Promise<{ area: string; id: string }> }) {
  const { area, id } = await params;
  if (!Object.hasOwn(paths, area) || !/^\d{1,15}$/.test(id)) return pdfUnavailable();
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return pdfUnavailable(401);
  return proxyPdf(paths[area](id), token, new URL(request.url).searchParams.get("view") === "1");
}
