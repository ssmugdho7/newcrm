"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, getT, requireAdmin } from "./api";
import type { Integration } from "./integrations";

export type IntegrationState = { message?: string; saved?: boolean; ok?: boolean; fields?: Record<string, string[]>; stamp?: number };

const validKey = (key: string) => /^[a-z_]{2,40}$/.test(key);

function failure(error: unknown, fallback: string): IntegrationState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted keys.", fields: error.fields };
    if (error.status === 429) return { message: "Too many tries in a row. Wait a minute and try again." };
    if (error.status === 403) return { message: "Only administrators can connect services." };
    if (error.status === 404) return { message: "That service isn't available. Reload the page." };
  }
  return { message: fallback };
}

async function check(key: string): Promise<{ ok: boolean; message: string }> {
  return (await crmApi<{ data: { ok: boolean; message: string } }>(`/integrations/${key}/test`, { method: "POST" })).data;
}

/**
 * Saves the keys typed in (a blank secret keeps the saved one). The API checks them with the service first:
 * keys the service turns down come back as a 422 on "keys" and nothing is saved.
 */
export async function saveIntegration(key: string, names: string[], _: IntegrationState, data: FormData): Promise<IntegrationState> {
  await requireAdmin();
  if (!validKey(key)) return { message: "That service isn't available." };
  const body: Record<string, string> = {};
  for (const name of names.filter(validKey)) {
    const value = data.get(name);
    body[name] = typeof value === "string" ? value.trim() : "";
  }
  const password = data.get("current_password");
  body.current_password = typeof password === "string" ? password : "";
  let result: { data: Integration; check: { ok: boolean; message: string } };
  try {
    result = await crmApi<{ data: Integration; check: { ok: boolean; message: string } }>(`/integrations/${key}`, { method: "PUT", body });
  } catch (error) {
    // No answer in time: the API may still have finished the job, so don't claim it didn't.
    if (error instanceof ApiError && error.status === 503) return { message: "The CRM didn't answer in time, so the keys may or may not be saved. Reload the page to see." };
    return failure(error, "The keys weren't saved. Try again.");
  }
  revalidatePath("/admin", "layout");
  const { check } = result;
  const t = await getT();
  return { saved: true, ok: check.ok, message: check.ok ? `${t("Saved.")} ${t(check.message)}` : t("Saved, but the service couldn't be reached to check them: {message}", { message: t(check.message) }), stamp: Date.now() };
}

export async function testIntegration(key: string): Promise<IntegrationState> {
  await requireAdmin();
  if (!validKey(key)) return { message: "That service isn't available." };
  try {
    const result = await check(key);
    return { saved: result.ok, ok: result.ok, message: result.message, stamp: Date.now() };
  } catch (error) {
    return failure(error, "The check didn't run. Try again.");
  }
}

export async function disconnectIntegration(key: string, _: IntegrationState, data: FormData): Promise<IntegrationState> {
  await requireAdmin();
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  if (!validKey(key)) return { message: "That service isn't available." };
  const password = data.get("current_password");
  try {
    await crmApi(`/integrations/${key}`, { method: "DELETE", body: { confirmation: "DELETE", current_password: typeof password === "string" ? password : "" } });
  } catch (error) {
    return failure(error, "It wasn't disconnected. Try again.");
  }
  revalidatePath("/admin", "layout");
  return { saved: true };
}
