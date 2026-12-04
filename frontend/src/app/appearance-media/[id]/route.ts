import { appearanceIdPattern, appearanceImageTypes } from "@/lib/appearance";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!appearanceIdPattern.test(id)) return new Response(null, { status: 404 });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response(null, { status: 503 });

  try {
    const upstream = await fetch(new URL(`/api/v1/public/appearance/media/${id}`, origin), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const mime = upstream.headers.get("Content-Type") ?? "";
    if (!upstream.ok || !appearanceImageTypes.includes(mime) || upstream.body === null) {
      return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
    }

    return new Response(upstream.body, {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
