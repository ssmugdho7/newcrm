export type SalesKind = "estimate" | "invoice";
export type SalesStatus = "draft" | "published" | "void";
export type SalesItem = { description: string; quantity: number; unit_cents: number };
export type SalesSummary = {
  id: number; number: string; kind: SalesKind; status: SalesStatus; title: string;
  total_cents: number; revision: number; customer?: { id: number; name: string };
  published_at: string | null; voided_at: string | null;
};
export type SalesDocument = SalesSummary & { notes: string | null; items: SalesItem[] };
export type SalesForm = { message?: string; fields?: Record<string, string[]>; saved?: boolean };

export const kindLabels = { estimate: "Estimate", invoice: "Invoice" };
export const statusLabels = { draft: "Draft", published: "Published", void: "Void" };
export const statusTone = { draft: "new", published: "won", void: "lost" };

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export function money(cents: number): string {
  return usd.format(cents / 100);
}

export function parseCents(raw: string): number | null {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, decimal = ""] = raw.split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
}
