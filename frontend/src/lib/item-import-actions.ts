"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission } from "./api";

export type ItemImportResult = {
  dry_run: boolean; new: number; updated: number; new_groups: string[]; skipped_count: number; columns: string[];
  skipped: { row: number; name: string; reason: string }[];
};
export type ItemImportState = { message?: string; result?: ItemImportResult };

/** Checks (dry run) or imports a CSV of price list items. The API validates every row. */
export async function importItems(_: ItemImportState, data: FormData): Promise<ItemImportState> {
  await requirePermission("sales.manage");
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a CSV file." };
  if (file.size > 2 * 1024 * 1024) return { message: "The file can be up to 2 MB (about 2,000 items)." };
  const body = new FormData();
  body.set("file", file);
  body.set("existing", data.get("existing") === "update" ? "update" : "skip");
  const dryRun = data.get("intent") !== "import";
  body.set("dry_run", dryRun ? "1" : "0");
  try {
    const { data: result } = await crmApi<{ data: ItemImportResult }>("/sales/items/import", { method: "POST", body });
    if (!dryRun) revalidatePath("/admin/sales/items");
    return { result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const first = Object.values(error.fields)[0]?.[0];
      return { message: first ?? "The file needs Description and Rate columns and at most 2,000 rows. Save the spreadsheet as CSV and try again." };
    }
    if (error instanceof ApiError && error.status === 403) return { message: "Only people who can change sales can import items." };
    return { message: "The file could not be imported. Try again." };
  }
}
