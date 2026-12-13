import { mediaUnavailable, proxyMedia } from "@/lib/media-proxy";

/** The sign-in free link of a file in a public media folder: /media/{key}/{name}. The key is the only secret; the name is for people. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string; name: string }> }) {
  const { key } = await params;
  if (!/^[A-Za-z0-9]{40}$/.test(key)) return mediaUnavailable();
  return proxyMedia(`/public/media/${key}`, undefined, "public, max-age=300");
}
