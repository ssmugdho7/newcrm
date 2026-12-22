"use server";

import { revalidatePath } from "next/cache";
import { ApiError, crmApi, requireAdmin } from "./api";
import { chosenIds } from "./chosen-ids";

export type ImportResult = {
  dry_run: boolean; ready: number; created: number; skipped_count: number; columns: string[];
  skipped: { row: number; name: string; reason: string }[];
};
export type ImportState = { message?: string; result?: ImportResult };

/** Checks (dry run) or imports a CSV of leads. The API validates every row. */
export async function importLeads(_: ImportState, data: FormData): Promise<ImportState> {
  await requireAdmin();
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a CSV file." };
  if (file.size > 2 * 1024 * 1024) return { message: "The file can be up to 2 MB (about 2,000 leads)." };
  const body = new FormData();
  body.set("file", file);
  for (const name of ["status", "source"]) {
    const value = data.get(name);
    if (typeof value === "string" && value) body.set(name, value);
  }
  for (const id of chosenIds(data, "assignee_ids")) body.append("assignee_ids[]", String(id));
  body.set("skip_duplicates", data.get("skip_duplicates") === "on" ? "1" : "0");
  const dryRun = data.get("intent") !== "import";
  body.set("dry_run", dryRun ? "1" : "0");
  try {
    const { data: result } = await crmApi<{ data: ImportResult }>("/leads/import", { method: "POST", body });
    if (!dryRun) revalidatePath("/admin/leads");
    return { result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const first = Object.values(error.fields)[0]?.[0];
      return { message: first ?? "The file needs a Name column and at most 2,000 rows. Save the spreadsheet as CSV and try again." };
    }
    if (error instanceof ApiError && error.status === 403) return { message: "Only administrators can import leads." };
    return { message: "The file could not be imported. Try again." };
  }
}
