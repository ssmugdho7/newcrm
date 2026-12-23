/** The price list (legacy "items"): saved items staff add to estimates and invoices. */
export type PriceGroup = { id: number; name: string; items_count: number };
export type PriceItem = {
  id: number; description: string; long_description: string | null; unit: string | null; rate_cents: number; active: boolean;
  group: { id: number; name: string } | null;
};
export type PriceListPage = { data: PriceItem[]; groups: PriceGroup[]; meta: { current_page: number; last_page: number; total: number }; can_manage: boolean };
export type PriceListState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
