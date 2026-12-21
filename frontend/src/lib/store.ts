export type StoreProduct = {
  id: number; name: string; category: string | null; description: string | null; unit: string | null;
  price_cents: number; current_price_cents: number; has_image: boolean; image_version: number | null;
  options: StoreOption[];
  sale_price_cents?: number | null; sale_ends_on?: string | null; active?: boolean;
};
export type StoreOption = { id: number; group: string | null; label: string; price_cents: number };
export const optionName = (option: StoreOption) => option.group ? `${option.group}: ${option.label}` : option.label;

/** Staff write choices one per line: "Door size: 2 car garage = 2900" (the group is optional). */
export const optionLines = (options: StoreOption[]) => options.map((o) => `${optionName(o)} = ${(o.price_cents / 100).toFixed(o.price_cents % 100 === 0 ? 0 : 2)}`).join("\n");

export type StoreCatalog = { data: StoreProduct[]; meta: { intro: string | null } };
export type StoreOrderRow = { id: number; invoice_id: number | null; customer: string | null; customer_id: number; ordered_by: string | null; items: string[]; total_cents: number; paid: boolean; void: boolean; ordered_at: string };
export type StoreAdmin = { data: StoreProduct[]; meta: { enabled: boolean; categories: string[]; orders: StoreOrderRow[] } };
export type StoreState = { saved?: boolean; message?: string; stamp?: number; fields?: Record<string, string[]> };

export const imageUrl = (product: StoreProduct) => `/store-image/${product.id}?v=${product.image_version ?? 0}`;
export const money = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 === 0 ? 0 : 2 });

/** Products grouped by category, in the API's order (category, then name). */
export function byCategory(products: StoreProduct[]) {
  const groups = new Map<string, StoreProduct[]>();
  for (const product of products) groups.set(product.category ?? "", [...(groups.get(product.category ?? "") ?? []), product]);
  return [...groups];
}
