import { cookies } from "next/headers";
import { forwardClientIp, sessionCookie } from "@/lib/api";

const privateImage = { "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const id = (value: string) => /^\d{1,15}$/.test(value) ? value : null;

/** Streams a job-site photo through the signed-in session; the API decides who may see it. */
export async function GET(request: Request, { params }: { params: Promise<{ area: string; project: string; photo: string }> }) {
  const route = await params;
  const project = id(route.project), photo = id(route.photo);
  if ((route.area !== "staff" && route.area !== "portal") || project === null || photo === null) return new Response("Photo unavailable.", { status: 404, headers: privateImage });
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return new Response("Sign in to see this photo.", { status: 401, headers: privateImage });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response("Photo unavailable.", { status: 503, headers: privateImage });
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "image/*" });
    await forwardClientIp(headers);
    const size = new URL(request.url).searchParams.get("size") === "thumb" ? "?size=thumb" : "";
    const path = route.area === "portal" ? `/api/v1/portal/projects/${project}/photos/${photo}${size}` : `/api/v1/projects/${project}/photos/${photo}${size}`;
    const response = await fetch(new URL(path, origin), { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) });
    const type = response.headers.get("Content-Type")?.split(";")[0].trim() ?? "";
    if (!response.ok || response.body === null || !imageTypes.includes(type)) {
      const status = [401, 403, 404].includes(response.status) ? response.status : 502;
      return new Response("Photo unavailable.", { status, headers: privateImage });
    }
    return new Response(response.body, { headers: { ...privateImage, "Content-Type": type } });
  } catch {
    return new Response("Photo unavailable.", { status: 503, headers: privateImage });
  }
}
