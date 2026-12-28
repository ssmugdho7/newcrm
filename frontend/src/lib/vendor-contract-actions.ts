"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import { parseCents } from "./sales";
import type { VendorContract } from "./vendor-contracts";

export type ContractState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; link?: string };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (data: FormData, name: string) => /^\d{4}-\d{2}-\d{2}$/.test(text(data, name)) ? text(data, name) : null;
const id = (raw: string) => /^\d{1,15}$/.test(raw) ? Number(raw) : null;

function failure(error: unknown, fallback = "The change could not be saved. Try again."): ContractState {
  if (error instanceof ApiError && error.status === 409) return { message: "This contract changed or can't do that right now. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to do that." };
  if (error instanceof ApiError && error.status === 404) return { message: "This contract is no longer available." };
  if (error instanceof ApiError && error.status === 429) return { message: "Too many tries. Wait a minute and try again." };
  return { message: fallback };
}

function refresh(contract?: number | null, vendor?: number | null) {
  revalidatePath("/admin/vendor-contracts");
  if (contract) revalidatePath(`/admin/vendor-contracts/${contract}`);
  if (vendor) revalidatePath(`/admin/vendors/${vendor}`);
}

/** Create (from a template or typed terms) or edit a draft. */
export async function saveVendorContract(contractId: number | null, revision: number | null, _: ContractState, data: FormData): Promise<ContractState> {
  await requirePermission("purchasing.manage");
  const rawValue = text(data, "value");
  const cents = rawValue === "" ? 0 : parseCents(rawValue);
  if (cents === null) return { message: "Enter the value in dollars, like 1250.00.", fields: { value: ["Enter the value in dollars."] } };
  const body = {
    ...(contractId ? { revision } : { vendor_id: id(text(data, "vendor_id")), template_id: id(text(data, "template_id")) }),
    project_id: id(text(data, "project_id")), title: text(data, "title"), body: text(data, "body") || null,
    value: (cents / 100).toFixed(2), starts_on: day(data, "starts_on"), ends_on: day(data, "ends_on"),
  };
  let result: { data: VendorContract };
  try {
    result = await crmApi(contractId ? `/vendor-contracts/${contractId}` : "/vendor-contracts", { method: contractId ? "PATCH" : "POST", body });
  } catch (error) { return failure(error); }
  refresh(result.data.id, result.data.vendor?.id);
  if (!contractId) redirect(`/admin/vendor-contracts/${result.data.id}`);
  return { saved: true, message: "Saved." };
}

/** send (optionally emailing the link), withdraw back to draft, or cancel. */
export async function transitionVendorContract(contractId: number, revision: number, action: "send" | "withdraw" | "cancel", _: ContractState, data: FormData): Promise<ContractState> {
  await requirePermission("purchasing.manage");
  if (action === "cancel" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  let result: { data: VendorContract; emailed: boolean };
  try {
    result = await crmApi(`/vendor-contracts/${contractId}/transition`, { method: "POST", body: { action, revision, email: data.get("email") === "on" } });
  } catch (error) { return failure(error); }
  refresh(contractId, result.data.vendor?.id);
  const messages = { send: result.emailed ? "Sent. The subcontractor got the link by email." : "Ready to sign. Share the link below with the subcontractor.", withdraw: "Back to draft. The old link no longer works.", cancel: "Contract cancelled." };
  return { saved: true, message: messages[action] };
}

export async function countersignVendorContract(contractId: number, revision: number, _: ContractState, data: FormData): Promise<ContractState> {
  await requirePermission("purchasing.manage");
  try {
    await crmApi(`/vendor-contracts/${contractId}/countersign`, { method: "POST", body: { revision, name: text(data, "name"), signature: text(data, "signature") } });
  } catch (error) { return failure(error); }
  refresh(contractId);
  return { saved: true, message: "Countersigned." };
}

export async function deleteVendorContract(contractId: number, revision: number, _: ContractState, data: FormData): Promise<ContractState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/vendor-contracts/${contractId}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The contract could not be deleted. Try again."); }
  refresh();
  redirect("/admin/vendor-contracts?saved=deleted");
}

export async function saveVendorContractTemplate(templateId: number | null, _: ContractState, data: FormData): Promise<ContractState> {
  await requirePermission("purchasing.manage");
  try {
    await crmApi(templateId ? `/vendor-contract-templates/${templateId}` : "/vendor-contract-templates", { method: templateId ? "PATCH" : "POST", body: { name: text(data, "name"), body: text(data, "body") } });
  } catch (error) { return failure(error); }
  revalidatePath("/admin/vendor-contracts/templates");
  return { saved: true, message: templateId ? "Template saved." : "Template added." };
}

export async function deleteVendorContractTemplate(templateId: number, _: ContractState, data: FormData): Promise<ContractState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/vendor-contract-templates/${templateId}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The template could not be deleted. Try again."); }
  revalidatePath("/admin/vendor-contracts/templates");
  return { saved: true };
}

/** The subcontractor's answer from the signed-out link. */
export async function answerVendorContract(contractId: number, hash: string, _: ContractState, data: FormData): Promise<ContractState> {
  if (!Number.isSafeInteger(contractId) || !/^[A-Za-z0-9]{40}$/.test(hash)) return { message: "This link is not valid." };
  const decision = text(data, "decision") === "decline" ? "decline" : "accept";
  const body = decision === "accept"
    ? { decision, name: text(data, "name"), email: text(data, "email") || null, signature: text(data, "signature"), agree: data.get("agree") === "on" }
    : { decision, email: text(data, "email") || null };
  try {
    await crmApi(`/public/vendor-contracts/${contractId}/${hash}/answer`, { method: "POST", body, authenticated: false });
  } catch (error) { return failure(error, "We couldn't save your answer. Try again."); }
  revalidatePath(`/subcontract/${contractId}/${hash}`);
  return { saved: true, message: decision === "decline" ? "Thanks. We let the team know you declined." : "Signed. Thank you! A copy stays on this page." };
}
