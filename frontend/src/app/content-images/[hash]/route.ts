/** Images inside help and training articles, fetched from the API so pages load them from this site. */
const types = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export async function GET(_: Request, { params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  if (!/^[A-Za-z0-9]{40}$/.test(hash)) return new Response(null, { status: 404 });
  const origin = process.env.CRM_API_ORIGIN;
  if (!origin) return new Response(null, { status: 503 });

  try {
    const upstream = await fetch(new URL(`/api/v1/public/content-images/${hash}`, origin), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const mime = upstream.headers.get("Content-Type") ?? "";
    if (!upstream.ok || !types.includes(mime) || upstream.body === null) {
      return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
    }

    return new Response(upstream.body, {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
