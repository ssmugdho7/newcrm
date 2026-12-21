import { cookies } from "next/headers";
import { sessionCookie } from "@/lib/api";
import { mediaUnavailable, proxyMedia } from "@/lib/media-proxy";

/** A store product's picture. Visitors see those of products for sale; signed-in staff also see hidden ones. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) return mediaUnavailable();
  const shown = await proxyMedia(`/public/store/products/${id}/image`, undefined, "public, max-age=3600");
  if (shown.ok) return shown;
  const token = (await cookies()).get(sessionCookie)?.value;
  return token ? proxyMedia(`/store/products/${id}/image`, token, "private, no-store") : shown;
}
