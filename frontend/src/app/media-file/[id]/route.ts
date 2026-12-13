import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { mediaUnavailable, proxyMedia } from "@/lib/media-proxy";

/** A media library file for signed-in staff: /media-file/{id} downloads it, ?inline=1 shows an image or PDF. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return mediaUnavailable();
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return mediaUnavailable(401);
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  return proxyMedia(`/media/files/${id}/download${inline ? "?inline=1" : ""}`, token, "private, no-store");
}
