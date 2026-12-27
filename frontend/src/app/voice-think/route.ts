import { forward, none, privateAnswer, sameOrigin } from "@/lib/voice-routes";

/** Whether an administrator has added a Claude key, and who works here: those names are written right. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return none(403);
  const [voice, staff] = await Promise.all([forward("/voice", { method: "GET" }, 8), forward("/staff", { method: "GET" }, 8)]);
  if (!voice.ok) return voice;
  const { data } = await voice.json() as { data: { ai: boolean } };
  const people = staff.ok ? (await staff.json() as { data: { name: string }[] }).data : [];
  return Response.json({ data: { ai: data.ai, names: people.map(({ name }) => name) } }, { headers: privateAnswer });
}

/** What was meant, when the voice's own rules are not sure. A Server Action would wait behind other actions of the page. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return none(403);
  const body = await request.text();
  return body.length > 60_000 ? none(422) : forward("/voice/think", { method: "POST", body }, 10);
}
