import { forward, none, sameOrigin } from "@/lib/voice-routes";

/** The numbers behind a spoken answer. A Server Action would wait behind other actions of the page. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return none(403);
  const asked = new URL(request.url).searchParams;
  const query = new URLSearchParams(["about", "period", "name", "customer", "kind", "id"].flatMap((name) => (asked.get(name) ? [[name, asked.get(name)!]] : [])));
  return forward(`/voice/answers?${query}`, { method: "GET" }, 12);
}
