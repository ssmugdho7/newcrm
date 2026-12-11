import { ApiError, crmApi } from "@/lib/api";
import { chatIdPattern } from "@/lib/chat";

const headers = { "Cache-Control": "private, no-store" };

/**
 * What the open chat page polls: "rooms" is the signed-in person's conversation list, a number is
 * one conversation (with ?before= for older messages). Laravel checks membership on every call.
 */
export async function GET(request: Request, { params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  const before = new URL(request.url).searchParams.get("before");
  if (room !== "rooms" && !chatIdPattern.test(room) || (before !== null && !chatIdPattern.test(before))) return Response.json({}, { status: 404, headers });
  try {
    return Response.json(await crmApi(room === "rooms" ? "/chat/rooms" : `/chat/rooms/${room}${before ? `?before=${before}` : ""}`), { headers });
  } catch (error) {
    return Response.json({}, { status: error instanceof ApiError && [401, 403, 404].includes(error.status) ? error.status : 502, headers });
  }
}
