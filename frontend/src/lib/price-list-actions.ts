"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, getT, requirePermission } from "./api";
import { parseCents } from "./sales";
import type { PriceListPage, PriceListState } from "./price-list";

/** Search for the picker on an estimate or invoice. */
export async function searchPriceList(query: string, group: number | null): Promise<PriceListPage | { error: string }> {
  await requirePermission("sales.manage");
  const params = new URLSearchParams({ per_page: "50" });
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  if (q) params.set("q", q);
  if (group !== null && Number.isSafeInteger(group) && group >= 0) params.set("group", String(group));
  try {
    return await crmApi<PriceListPage>(`/sales/items?${params}`);
  } catch {
    return { error: "The price list could not be loaded. Try again." };
  }
}

const problems = {
  item: { gone: "This item no longer exists.", failed: "The item could not be saved. Try again." },
  group: { gone: "This group no longer exists.", failed: "The group could not be saved. Try again." },
} as const;

function failure(error: unknown, what: keyof typeof problems): PriceListState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    if (error.status === 403) return { message: "You do not have permission to change the price list." };
    if (error.status === 404) return { message: problems[what].gone };
  }
  return { message: problems[what].failed };
}

const refresh = () => revalidatePath("/admin/sales/items");

/** Creates (id null) or updates an item. */
export async function savePriceItem(id: number | null, _: PriceListState, data: FormData): Promise<PriceListState> {
  await requirePermission("sales.manage");
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return { message: "Invalid item." };
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const rate = parseCents(text("rate"));
  if (!text("description")) return { message: "Give the item a name.", fields: { description: ["Give the item a name."] } };
  if (rate === null) return { message: "Enter a price such as 95 or 95.50.", fields: { rate: ["Enter a price such as 95 or 95.50."] } };
  const group = text("sales_item_group_id");
  const body = {
    description: text("description"), long_description: text("long_description") || null, unit: text("unit") || null, rate_cents: rate,
    sales_item_group_id: /^\d{1,15}$/.test(group) ? Number(group) : null, active: id === null ? true : data.get("active") === "on",
  };
  try {
    await crmApi(id === null ? "/sales/items" : `/sales/items/${id}`, { method: id === null ? "POST" : "PATCH", body });
  } catch (error) {
    return failure(error, "item");
  }
  refresh();
  return { saved: true, message: id === null ? "Item added to the price list." : "Item saved." };
}

export async function deletePriceItem(id: number, _: PriceListState, data: FormData): Promise<PriceListState> {
  await requirePermission("sales.manage");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/sales/items/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error, "item");
  }
  refresh();
  return { saved: true, message: "Item deleted." };
}

/** Creates (id null) or renames a group. */
export async function savePriceGroup(id: number | null, _: PriceListState, data: FormData): Promise<PriceListState> {
  await requirePermission("sales.manage");
  const name = String(data.get("name") ?? "").trim();
  if (!name) return { message: "Name the group.", fields: { name: ["Name the group."] } };
  try {
    await crmApi(id === null ? "/sales/items/groups" : `/sales/items/groups/${id}`, { method: id === null ? "POST" : "PATCH", body: { name } });
  } catch (error) {
    return failure(error, "group");
  }
  refresh();
  return { saved: true, message: id === null ? "Group added." : "Group renamed." };
}

export async function deletePriceGroup(id: number, _: PriceListState, data: FormData): Promise<PriceListState> {
  await requirePermission("sales.manage");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/sales/items/groups/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error, "group");
  }
  refresh();
  return { saved: true, message: "Group deleted. Its items are now ungrouped." };
}

/** "Save to price list" on an estimate or invoice line: adds the typed line as a new price list item. */
export async function saveLineToPriceList(description: string, price: string): Promise<PriceListState> {
  await requirePermission("sales.manage");
  const name = String(description ?? "").trim().slice(0, 200);
  const rate = parseCents(String(price ?? ""));
  if (!name) return { message: "Describe the item first." };
  if (rate === null) return { message: "Enter a price such as 95 or 95.50 first." };
  try {
    await crmApi("/sales/items", { method: "POST", body: { description: name, long_description: null, unit: null, rate_cents: rate, sales_item_group_id: null, active: true } });
  } catch (error) {
    return failure(error, "item");
  }
  refresh();
  return { saved: true, message: (await getT())("“{name}” is now in the price list.", { name }) };
}
