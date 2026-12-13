"use server";

import { revalidatePath } from "next/cache";
import { ApiError, crmApi, requireUser } from "./api";
import type { DashboardWidget } from "./crm";

export type LayoutState = { saved?: boolean; message?: string; order?: DashboardWidget[]; hidden?: DashboardWidget[] };

const widgets: DashboardWidget[] = ["announcements", "lead_totals", "pipeline_mix", "my_todos", "my_tasks", "coming_up", "unpaid_invoices", "recent_leads"];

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
