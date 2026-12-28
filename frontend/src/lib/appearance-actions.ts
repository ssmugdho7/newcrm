"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi } from "./api";
import { appearanceDefaults, appearanceImageMaxBytes, appearanceImageTypes, appearanceSlots, type AppearanceSlot, type AppearanceState } from "./appearance";

export async function saveAppearance(_: AppearanceState, data: FormData): Promise<AppearanceState> {
  const input = new FormData();
  for (const key of Object.keys(appearanceDefaults)) {
    const value = data.get(key);
    if (typeof value === "string") input.set(key, value);
  }
  for (const key of appearanceSlots.map((slot) => `${slot}_file`)) {
    const file = data.get(key);
    if (file instanceof File && file.size > 0) {
      if (!appearanceImageTypes.includes(file.type) || file.size > appearanceImageMaxBytes) {
        return { fields: { [key]: ["Choose a JPEG, PNG, or WebP image up to 1.5 MB."] } };
      }
      input.set(key, file);
    }
  }
  try {
    await crmApi("/appearance", { method: "POST", body: input });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      return { message: "Check the highlighted fields.", fields: error.fields };
    }
    return { message: "Appearance could not be saved. Please try again." };
  }

  revalidatePath("/", "layout");
  return { saved: true, message: "Appearance published." };
}

export async function removeAppearanceImage(slot: AppearanceSlot, _: AppearanceState, data: FormData): Promise<AppearanceState> {
  const confirmation = data.get("confirmation");
  if (!appearanceSlots.includes(slot) || confirmation !== "DELETE") {
    return { message: "Type DELETE exactly to remove the image." };
  }
  try {
    await crmApi(`/appearance/images/${slot}`, { method: "DELETE", body: { confirmation } });
  } catch {
    return { message: "The image could not be removed. Please try again." };
  }

  revalidatePath("/", "layout");
  return { saved: true };
}
