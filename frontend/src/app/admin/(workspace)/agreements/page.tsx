import { redirect } from "@/platform/navigation";

/** The address contracts and proposals had before each got its own page. */
export default async function Agreements({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; tag?: string }> }) {
  const { view, q, tag } = await searchParams;
  const states: Record<string, [string, string]> = { waiting: ["state", "waiting"], drafts: ["state", "draft"], accepted: ["signature", "signed"] };
  const query = new URLSearchParams(typeof view === "string" && states[view] ? [states[view]] : []);
  if (typeof q === "string" && q) query.set("q", q);
  if (typeof tag === "string" && tag) query.set("tag", tag);
  redirect(`${view === "proposals" ? "/admin/proposals" : "/admin/contracts"}${query.size ? `?${query}` : ""}`);
}
