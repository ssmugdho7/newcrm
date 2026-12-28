"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";
import type { TagRecord } from "./record-tags";

export type TagState = { saved?: boolean; message?: string; tags?: string[] };

export async function saveRecordTags(type: TagRecord, id: number, tags: string[]): Promise<TagState> {
  await requireUser("staff");
  try {
    const result = await crmApi<{ data: string[] }>("/record-tags/record", { method: "PUT", body: { record_type: type, record_id: id, tags } });
    revalidatePath("/admin", "layout");
    return { saved: true, tags: result.data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the tags and try again." };
    if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to change these tags." };
    if (error instanceof ApiError && error.status === 404) return { message: "This record is no longer available. Refresh the page." };
    return { message: "The tags didn't save. Try again." };
  }
}
