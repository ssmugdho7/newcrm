"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";
import type { DashboardWidget } from "./crm";

export type LayoutState = { saved?: boolean; message?: string; order?: DashboardWidget[]; hidden?: DashboardWidget[] };

const widgets: DashboardWidget[] = ["announcements", "lead_totals", "pipeline_mix", "my_todos", "my_tasks", "coming_up", "unpaid_invoices", "world_clocks", "recent_leads"];

/** Saves the order and hidden widgets. Empty lists put the overview back to the standard layout. */
export async function saveDashboardLayout(order: DashboardWidget[], hidden: DashboardWidget[]): Promise<LayoutState> {
  await requireUser("staff");
  const valid = (list: DashboardWidget[]) => Array.isArray(list) && list.length <= widgets.length && list.every((key) => widgets.includes(key));
  if (!valid(order) || !valid(hidden)) return { message: "That layout isn't possible." };
  let saved: { order: DashboardWidget[]; hidden: DashboardWidget[] };
  try {
    saved = (await crmApi<{ data: { order: DashboardWidget[]; hidden: DashboardWidget[] } }>("/dashboard/layout", { method: "PUT", body: { order, hidden } })).data;
  } catch (error) {
    return { message: error instanceof ApiError && error.status === 422 ? "That layout isn't possible. Reload the page and try again." : "That didn't save. Try again." };
  }
  revalidatePath("/admin");
  return { saved: true, order: saved.order, hidden: saved.hidden, message: order.length ? "Your overview is saved." : "Back to the standard overview." };
}

export type ClocksState = { saved?: boolean; message?: string; zones?: string[] };

/** Saves the cities on the World clocks widget. An empty list goes back to the default clocks. */
export async function saveWorldClocks(zones: string[]): Promise<ClocksState> {
  await requireUser("staff");
  if (!Array.isArray(zones) || zones.length > 6 || zones.some((zone) => typeof zone !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$|^UTC$/.test(zone))) {
    return { message: "Pick up to 6 different time zones." };
  }
  try {
    const { data } = await crmApi<{ data: { zones: string[] } }>("/dashboard/clocks", { method: "PUT", body: { zones } });
    revalidatePath("/admin");
    return { saved: true, zones: data.zones, message: "Clocks saved." };
  } catch (error) {
    return { message: error instanceof ApiError && error.status === 422 ? "Pick up to 6 different time zones." : "That didn't save. Try again." };
  }
}
