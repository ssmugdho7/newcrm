export type SalesItem = { description: string; quantity: number; unit_cents: number };
export type SalesDocument = {
  id: number; number: string; kind: "estimate" | "invoice"; status: "draft" | "published" | "void";
  title: string; notes?: string | null; items?: SalesItem[]; total_cents: number; revision: number;
  customer?: { id: number; name: string }; published_at: string | null;
};
export const salesLabels = { estimate: "Estimate", invoice: "Invoice", draft: "Draft", published: "Published", void: "Void" };
export const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
