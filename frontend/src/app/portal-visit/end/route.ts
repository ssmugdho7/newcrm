import { redirect } from "next/navigation";
import { endPortalVisit } from "@/lib/session";

/** Where an administrator lands when their look at the portal ran out: back on their own session. */
export async function GET() {
  redirect(await endPortalVisit());
}
