"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireAdmin } from "@/lib/api";

type AddonState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

function failure(error: unknown): AddonState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Review the highlighted fields and try again.", fields: error.fields };
    if (error.status === 502) return { message: "Bluehost could not verify the connection. Check the cPanel username, token and account access." };
    if (error.status === 503) return { message: "The cPanel integration is unavailable. Check the approved host configuration." };
    if (error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
    if (error.status === 409) return { message: "Install this add-on before saving settings." };
    if (error.status === 403) return { message: "Only administrators can manage add-ons." };
    if (error.status === 404) return { message: "This add-on is unavailable." };
  }
  return { message: "We couldn’t update this add-on. Try again." };
}

export async function installAddon(key: string): Promise<AddonState> {
  await requireAdmin();
  try {
    await crmApi(`/addons/${encodeURIComponent(key)}/install`, { method: "POST" });
  } catch (error) {
    return failure(error);
  }

  revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function uninstallAddon(key: string, _state: AddonState, data: FormData): Promise<AddonState> {
  await requireAdmin();
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly to uninstall this add-on." };

  try {
    await crmApi(`/addons/${encodeURIComponent(key)}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }

  revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function saveAddonSettings(key: string, _state: AddonState, data: FormData): Promise<AddonState> {
  await requireAdmin();
  const settings = Object.fromEntries(
    Array.from(data.entries()).filter(([name, value]) => !name.startsWith("$ACTION_") && typeof value === "string"),
  );

  try {
    await crmApi(`/addons/${encodeURIComponent(key)}/settings`, { method: "PUT", body: { settings } });
  } catch (error) {
    return failure(error);
  }

  revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function setupAddon(key: string, _state: AddonState, data: FormData): Promise<AddonState> {
  await requireAdmin();
  try {
    await crmApi(`/addons/${encodeURIComponent(key)}/install`, {
      method: "POST",
      body: { username: data.get("username"), token: data.get("token") },
    });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function testAddonConnection(key: string): Promise<AddonState> {
  await requireAdmin();
  try {
    await crmApi(`/addons/${encodeURIComponent(key)}/test-connection`, { method: "POST" });
  } catch (error) {
    return failure(error);
  }
  return { saved: true };
}

async function changeLock(key: string, request: { method: "PUT" | "DELETE"; body?: { code: string } }): Promise<AddonState> {
  await requireAdmin();
  try {
    await crmApi(`/module-locks/${encodeURIComponent(key)}`, request);
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "That code is not right." };
    if (error instanceof ApiError && error.status === 403) return { message: "Only the administrator who holds the code can do this." };
    if (error instanceof ApiError && error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
    return { message: "We couldn’t change this module. Try again." };
  }
  revalidatePath("/admin", "layout");
  return {};
}

export async function unlockModule(key: string, _state: AddonState, data: FormData): Promise<AddonState> {
  return changeLock(key, { method: "PUT", body: { code: String(data.get("code") ?? "") } });
}

export async function lockModule(key: string): Promise<AddonState> {
  return changeLock(key, { method: "DELETE" });
}
