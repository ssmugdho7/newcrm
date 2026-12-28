"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi } from "./api";

export type UploadTypesState = { message?: string; saved?: boolean };

const typePattern = /^[a-z0-9]{2,5}$/;

export async function saveUploadTypes(_: UploadTypesState, data: FormData): Promise<UploadTypesState> {
  const types = data.getAll("types").filter((value): value is string => typeof value === "string" && typePattern.test(value));
  if (!types.length) return { message: "Choose at least one file type." };
  try {
    await crmApi("/settings/upload-types", { method: "PUT", body: { types } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields ?? {})[0]?.[0] ?? "Choose file types from the list." };
    return { message: "The file types could not be saved. Please try again." };
  }
  revalidatePath("/", "layout");
  return { saved: true, message: "File types saved. Uploads now follow this list." };
}
