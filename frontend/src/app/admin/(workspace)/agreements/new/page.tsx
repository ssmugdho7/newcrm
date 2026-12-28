import { redirect } from "@/platform/navigation";

export default async function NewAgreement({ searchParams }: { searchParams: Promise<{ kind?: string; customer?: string; lead?: string }> }) {
  const { kind, customer, lead } = await searchParams;
  const query = new URLSearchParams([["customer", customer], ["lead", lead]].filter((pair): pair is [string, string] => typeof pair[1] === "string"));
  redirect(`${kind === "proposal" ? "/admin/proposals" : "/admin/contracts"}/new${query.size ? `?${query}` : ""}`);
}
