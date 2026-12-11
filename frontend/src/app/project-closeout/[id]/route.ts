import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { pdfUnavailable, proxyPdf } from "@/lib/pdf-proxy";

/** /project-closeout/{id}: the staff closeout PDF of a project (permits, approved change orders, sign-offs). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return pdfUnavailable();
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return pdfUnavailable(401);
  return proxyPdf(`/projects/${id}/closeout-pdf`, token);
}
