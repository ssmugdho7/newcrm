import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";
import { recordId } from "@/lib/purchasing";

const privateDownload = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** A job applicant's resume or license. The API allows it only for staff with the team and payroll grant. */
export async function GET(_: Request, { params }: { params: Promise<{ application: string; file: string }> }) {
  const route = await params;
  const application = recordId(route.application), id = recordId(route.file);
  if (application === null || id === null) return new Response("File unavailable.", { status: 404, headers: privateDownload });
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return new Response("Sign in to download a file.", { status: 401, headers: privateDownload });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response("File unavailable.", { status: 503, headers: privateDownload });

  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "application/octet-stream" });
    await forwardClientIp(headers);
    const response = await fetch(new URL(`/api/v1/job-applications/${application}/files/${id}`, origin), {
      headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok || response.body === null) {
      const status = [401, 403, 404].includes(response.status) ? response.status : 502;
      return new Response("File unavailable.", { status, headers: privateDownload });
    }
    const disposition = response.headers.get("Content-Disposition");
    return new Response(response.body, {
      headers: {
        ...privateDownload,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": /^attachment(?:;|$)/i.test(disposition ?? "") ? disposition! : 'attachment; filename="download"',
      },
    });
  } catch {
    return new Response("File unavailable.", { status: 503, headers: privateDownload });
  }
}
