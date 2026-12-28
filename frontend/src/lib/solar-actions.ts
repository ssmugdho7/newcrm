"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import type { SolarAnalysis } from "./solar";

export type SolarState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; stamp?: number };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const optional = (data: FormData, name: string) => text(data, name) || null;
const numberOrNull = (data: FormData, name: string) => {
  const value = text(data, name).replace(/[$,\s]/g, "");
  return value === "" ? null : Number(value);
};
const idOrNull = (data: FormData, name: string) => {
  const value = Number(text(data, name));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
};
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
const validToken = (token: string) => /^[a-f0-9]{48}$/.test(token);

function failure(error: unknown, fallback: string): SolarState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: "That can't be done now. Reload the page to see the latest." };
    if (error.status === 403) return { message: "You don't have the grant for this. Ask an administrator." };
    if (error.status === 404) return { message: "That isn't available any more. Reload the page." };
    if (error.status === 429) return { message: "Too many tries in a row. Wait a minute and try again." };
  }
  return { message: fallback };
}

function person(data: FormData) {
  return {
    first_name: text(data, "first_name"), last_name: optional(data, "last_name"), email: optional(data, "email"), phone: optional(data, "phone"),
    address: text(data, "address"), city: optional(data, "city"), state: optional(data, "state")?.toUpperCase() ?? null, zip: optional(data, "zip"),
    utility_id: idOrNull(data, "utility_id"), panel_equipment_id: idOrNull(data, "panel_equipment_id"),
    annual_consumption_kwh: numberOrNull(data, "annual_consumption_kwh"), average_monthly_bill: numberOrNull(data, "average_monthly_bill"),
    method: text(data, "method") === "quick_estimate" ? "quick_estimate" : "google_solar",
  };
}

export async function createAnalysis(leadId: number | null, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  let id: number;
  try {
    const body = { ...person(data), inverter_equipment_id: idOrNull(data, "inverter_equipment_id"), panel_watts: numberOrNull(data, "panel_watts"),
      lead_id: leadId && validId(leadId) ? leadId : null };
    id = (await crmApi<{ data: SolarAnalysis }>("/solar/analyses", { method: "POST", body })).data.id;
  } catch (error) {
    return failure(error, "The analysis didn't run. Try again.");
  }
  revalidatePath("/admin/solar");
  redirect(`/admin/solar/${id}`);
}

async function analysisStep(id: number, path: string, fallback: string, body?: unknown): Promise<SolarState> {
  await requirePermission("solar.manage");
  if (!validId(id)) return { message: "That analysis isn't available." };
  try {
    await crmApi(`/solar/analyses/${id}/${path}`, { method: "POST", body });
  } catch (error) {
    return failure(error, fallback);
  }
  revalidatePath(`/admin/solar/${id}`);
  revalidatePath("/admin/solar");
  return { saved: true, stamp: Date.now() };
}

export async function makeSolarLead(id: number): Promise<SolarState> {
  const state = await analysisStep(id, "lead", "The lead wasn't made. Try again.");
  return state.saved ? { ...state, message: "Lead made. It is in Leads with the source Solar Portal." } : state;
}

export async function makeSolarProposal(id: number): Promise<SolarState> {
  const state = await analysisStep(id, "proposals", "The proposal wasn't made. Try again.");
  return state.saved ? { ...state, message: "Proposal ready. Send it, or copy its link." } : state;
}

export async function makeSolarContract(id: number, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  const template = idOrNull(data, "template_id");
  if (!validId(id)) return { message: "That analysis isn't available." };
  if (!template) return { message: "Choose a contract template.", fields: { template_id: ["Choose a contract template."] } };
  let agreement: number;
  try {
    agreement = (await crmApi<{ data: { id: number } }>(`/solar/analyses/${id}/contracts`, { method: "POST", body: { template_id: template } })).data.id;
  } catch (error) {
    return failure(error, "The contract wasn't made. Try again.");
  }
  revalidatePath(`/admin/solar/${id}`);
  redirect(`/admin/contracts/${agreement}`);
}

export async function sendSolarProposal(proposal: number, analysis: number, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  if (!validId(proposal) || !validId(analysis)) return { message: "That proposal isn't available." };
  try {
    await crmApi(`/solar/proposals/${proposal}/send`, { method: "POST", body: { email: text(data, "email"), message: optional(data, "message") } });
  } catch (error) {
    return failure(error, "The proposal wasn't sent. Try again.");
  }
  revalidatePath(`/admin/solar/${analysis}`);
  return { saved: true, message: "Proposal sent.", stamp: Date.now() };
}

export async function commentOnSolarProposal(proposal: number, analysis: number, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  const body = text(data, "body");
  if (!body) return { message: "Write the comment first.", fields: { body: ["Write the comment first."] } };
  if (!validId(proposal) || !validId(analysis)) return { message: "That proposal isn't available." };
  try {
    await crmApi(`/solar/proposals/${proposal}/comments`, { method: "POST", body: { body } });
  } catch (error) {
    return failure(error, "The comment wasn't saved. Try again.");
  }
  revalidatePath(`/admin/solar/${analysis}`);
  return { saved: true, stamp: Date.now() };
}

export async function deleteSolarAnalysis(id: number, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  try {
    await crmApi(`/solar/analyses/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error, "The analysis wasn't deleted. Try again.");
  }
  revalidatePath("/admin/solar");
  redirect("/admin/solar?deleted=1");
}

export async function saveSolarSettings(names: string[], _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  const body: Record<string, unknown> = {
    pricing_mode: text(data, "pricing_mode") === "watt" ? "watt" : "panel",
    required_quality: text(data, "required_quality") || "BASE",
    default_state: text(data, "default_state").toUpperCase(),
    public_enabled: data.get("public_enabled") === "on",
    public_create_lead: data.get("public_create_lead") === "on",
  };
  for (const name of names.filter((item) => /^[a-z0-9_]{1,40}$/.test(item))) body[name] = numberOrNull(data, name);
  try {
    await crmApi("/solar/settings", { method: "PUT", body });
  } catch (error) {
    return failure(error, "The settings didn't save. Try again.");
  }
  revalidatePath("/admin/solar/settings");
  return { saved: true, message: "Solar settings saved.", stamp: Date.now() };
}

export async function saveSolarEquipment(id: number | null, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  const body = {
    kind: text(data, "kind"), manufacturer: text(data, "manufacturer"), model: text(data, "model"), watts: numberOrNull(data, "watts"),
    warranty_years: numberOrNull(data, "warranty_years"), cost: numberOrNull(data, "cost"), sale_price: numberOrNull(data, "sale_price"), active: data.get("active") === "on",
  };
  try {
    await crmApi(id ? `/solar/equipment/${id}` : "/solar/equipment", { method: id ? "PUT" : "POST", body });
  } catch (error) {
    return failure(error, "The equipment didn't save. Try again.");
  }
  revalidatePath("/admin/solar/settings");
  return { saved: true, message: id ? "Equipment saved." : "Equipment added.", stamp: Date.now() };
}

export async function saveSolarUtility(id: number | null, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  const body = { name: text(data, "name"), short_name: optional(data, "short_name"), service_area: optional(data, "service_area"), website: optional(data, "website"), active: data.get("active") === "on" };
  try {
    await crmApi(id ? `/solar/utilities/${id}` : "/solar/utilities", { method: id ? "PUT" : "POST", body });
  } catch (error) {
    return failure(error, "The utility didn't save. Try again.");
  }
  revalidatePath("/admin/solar/settings");
  return { saved: true, message: id ? "Utility saved." : "Utility added.", stamp: Date.now() };
}

export async function deleteSolarItem(kind: "equipment" | "utilities", id: number, _: SolarState, data: FormData): Promise<SolarState> {
  await requirePermission("solar.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  if (!validId(id) || (kind !== "equipment" && kind !== "utilities")) return { message: "That isn't available." };
  try {
    await crmApi(`/solar/${kind}/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error, "It wasn't deleted. Try again.");
  }
  revalidatePath("/admin/solar/settings");
  return { saved: true };
}

// ----- Public: the calculator and the customer's proposal link ------------------------------

export async function requestSolarEstimate(lang: "en" | "es", _: SolarState, data: FormData): Promise<SolarState> {
  let token: string;
  try {
    token = (await crmApi<{ data: { token: string } }>("/public/solar/estimate", {
      method: "POST", authenticated: false, body: { ...person(data), panel_watts: numberOrNull(data, "panel_watts"), company_website: optional(data, "company_website") },
    })).data.token;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { message: "The solar calculator is closed right now. Please call us for an estimate." };
    return failure(error, "Your estimate didn't go through. Please try again.");
  }
  redirect(`/solar/report/${token}${lang === "es" ? "?lang=es" : ""}`);
}

export async function answerSolarProposal(token: string, _: SolarState, data: FormData): Promise<SolarState> {
  if (!validToken(token)) return { message: "This link isn't valid." };
  const decision = text(data, "decision") === "decline" ? "decline" : "accept";
  try {
    await crmApi(`/public/solar/proposals/${token}/answer`, { method: "POST", authenticated: false,
      body: { decision, name: optional(data, "name"), email: optional(data, "email"), phone: optional(data, "phone") } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "This proposal is no longer open. Contact us for a new one." };
    return failure(error, "Your answer didn't go through. Please try again.");
  }
  revalidatePath(`/solar/proposal/${token}`);
  return { saved: true, message: decision === "accept" ? "Thank you! We'll be in touch about the next steps." : "Thanks for letting us know.", stamp: Date.now() };
}

export async function commentOnPublicSolarProposal(token: string, _: SolarState, data: FormData): Promise<SolarState> {
  if (!validToken(token)) return { message: "This link isn't valid." };
  try {
    await crmApi(`/public/solar/proposals/${token}/comments`, { method: "POST", authenticated: false,
      body: { name: text(data, "name"), email: optional(data, "email"), body: text(data, "body") } });
  } catch (error) {
    return failure(error, "Your question didn't go through. Please try again.");
  }
  revalidatePath(`/solar/proposal/${token}`);
  return { saved: true, message: "Sent. We'll answer here and by phone or email.", stamp: Date.now() };
}
