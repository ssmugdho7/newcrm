"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import { recordId } from "./purchasing";
import { parseCents } from "./sales";
import type { VendorBill, VendorQuote } from "./vendor-bills";

export type BillState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (data: FormData, name: string) => /^\d{4}-\d{2}-\d{2}$/.test(text(data, name)) ? text(data, name) : null;

function failure(error: unknown, fallback = "The change could not be saved. Try again."): BillState {
  if (error instanceof ApiError && error.status === 409) return { message: "This changed or can't do that right now. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to do that." };
  if (error instanceof ApiError && error.status === 404) return { message: "This record is no longer available." };
  return { message: fallback };
}

function refresh(kind: "bills" | "quotes", id?: number | null, vendor?: number | null) {
  for (const path of [`/admin/vendor-${kind}`, "/admin/purchase-orders", "/admin/expenses", "/admin/trash"]) revalidatePath(path);
  if (id) revalidatePath(`/admin/vendor-${kind}/${id}`);
  if (vendor) revalidatePath(`/admin/vendors/${vendor}`);
}

function amount(data: FormData, name = "amount"): number | null {
  return parseCents(text(data, name));
}

export async function saveVendorBill(id: number | null, revision: number | null, _: BillState, data: FormData): Promise<BillState> {
  await requirePermission("purchasing.manage");
  const vendor = recordId(text(data, "vendor_id"));
  if (vendor === null) return { message: "Choose who sent the bill.", fields: { vendor_id: ["Choose a subcontractor or supplier."] } };
  const cents = amount(data);
  if (cents === null) return { message: "Enter the bill amount, like 1250 or 1250.50.", fields: { amount_cents: ["Enter the bill amount."] } };
  const body = {
    vendor_id: vendor, project_id: recordId(text(data, "project_id")), purchase_order_id: recordId(text(data, "purchase_order_id")),
    number: text(data, "number") || null, title: text(data, "title"), amount_cents: cents, billed_on: day(data, "billed_on"), due_on: day(data, "due_on"),
    notes: text(data, "notes") || null, revision: revision ?? undefined,
  };
  let result: { data: VendorBill };
  try {
    result = await crmApi(id ? `/vendor-bills/${id}` : "/vendor-bills", { method: id ? "PATCH" : "POST", body });
  } catch (error) { return failure(error); }
  refresh("bills", result.data.id, vendor);
  if (!id) redirect(`/admin/vendor-bills/${result.data.id}`);
  return { saved: true, message: "Saved." };
}

export async function payVendorBill(id: number, revision: number, _: BillState, data: FormData): Promise<BillState> {
  await requirePermission("purchasing.manage");
  const cents = amount(data);
  if (cents === null || cents < 1) return { message: "Enter the amount paid, like 500 or 500.25.", fields: { amount_cents: ["Enter the amount paid."] } };
  try {
    await crmApi(`/vendor-bills/${id}/payments`, { method: "POST", body: { revision, amount_cents: cents, paid_on: day(data, "paid_on"), method: text(data, "method"), reference: text(data, "reference") || null } });
  } catch (error) { return failure(error); }
  refresh("bills", id);
  return { saved: true, message: "Payment recorded." };
}

export async function deleteBillPayment(id: number, revision: number, payment: number, _: BillState, data: FormData): Promise<BillState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/vendor-bills/${id}/payments/${payment}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The payment could not be removed. Try again."); }
  refresh("bills", id);
  return { saved: true };
}

export async function changeVendorBill(id: number, revision: number, operation: "void" | "reopen" | "expense" | "delete", _: BillState, data: FormData): Promise<BillState> {
  await requirePermission("purchasing.manage");
  if (operation === "delete" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    if (operation === "delete") await crmApi(`/vendor-bills/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    else if (operation === "expense") await crmApi(`/vendor-bills/${id}/expense`, { method: "POST", body: { revision, billable: data.get("billable") === "on" } });
    else await crmApi(`/vendor-bills/${id}/transition`, { method: "POST", body: { revision, action: operation } });
  } catch (error) {
    if (operation === "expense" && error instanceof ApiError && error.status === 403) return { message: "Recording expenses also needs the sales and finance permission." };
    return failure(error);
  }
  refresh("bills", id);
  if (operation === "delete") redirect("/admin/vendor-bills?saved=deleted");
  return { saved: true };
}

export async function saveVendorQuote(id: number | null, revision: number | null, _: BillState, data: FormData): Promise<BillState> {
  await requirePermission("purchasing.manage");
  const vendor = recordId(text(data, "vendor_id"));
  if (vendor === null) return { message: "Choose who sent the quote.", fields: { vendor_id: ["Choose a subcontractor or supplier."] } };
  const cents = amount(data);
  if (cents === null) return { message: "Enter the quoted amount, like 1250 or 1250.50.", fields: { amount_cents: ["Enter the quoted amount."] } };
  const body = {
    vendor_id: vendor, project_id: recordId(text(data, "project_id")), number: text(data, "number") || null, title: text(data, "title"),
    amount_cents: cents, quoted_on: day(data, "quoted_on"), valid_until: day(data, "valid_until"), notes: text(data, "notes") || null, revision: revision ?? undefined,
  };
  let result: { data: VendorQuote };
  try {
    result = await crmApi(id ? `/vendor-quotes/${id}` : "/vendor-quotes", { method: id ? "PATCH" : "POST", body });
  } catch (error) { return failure(error); }
  refresh("quotes", result.data.id, vendor);
  if (!id) redirect(`/admin/vendor-quotes/${result.data.id}`);
  return { saved: true, message: "Saved." };
}

export async function changeVendorQuote(id: number, revision: number, operation: "accept" | "decline" | "reopen" | "order" | "delete", _: BillState, data: FormData): Promise<BillState> {
  await requirePermission("purchasing.manage");
  if (operation === "delete" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  let order: number | null = null;
  try {
    if (operation === "delete") await crmApi(`/vendor-quotes/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    else if (operation === "order") order = (await crmApi<{ data: { created_order_id: number } }>(`/vendor-quotes/${id}/order`, { method: "POST", body: { revision } })).data.created_order_id;
    else await crmApi(`/vendor-quotes/${id}/transition`, { method: "POST", body: { revision, action: operation } });
  } catch (error) { return failure(error); }
  refresh("quotes", id);
  if (operation === "delete") redirect("/admin/vendor-quotes?saved=deleted");
  if (order) redirect(`/admin/purchase-orders/${order}`);
  return { saved: true };
}
