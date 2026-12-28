"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission } from "./api";
import { recordId, type PurchaseOrder, type Vendor } from "./purchasing";
import { parseCents } from "./sales";

export type PurchasingState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (data: FormData, name: string) => /^\d{4}-\d{2}-\d{2}$/.test(text(data, name)) ? text(data, name) : null;

function failure(error: unknown, fallback = "The change could not be saved. Try again."): PurchasingState {
  if (error instanceof ApiError && error.status === 409) return { message: "This changed or can't do that right now. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to do that." };
  if (error instanceof ApiError && error.status === 404) return { message: "This record is no longer available." };
  return { message: fallback };
}

function refresh(vendor?: number | null, order?: number | null) {
  for (const path of ["/admin/vendors", "/admin/purchase-orders", "/admin/trash", "/admin/expenses"]) revalidatePath(path);
  if (vendor) revalidatePath(`/admin/vendors/${vendor}`);
  if (order) revalidatePath(`/admin/purchase-orders/${order}`);
}

export async function saveVendor(id: number | null, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  const type = text(data, "type");
  if (type !== "subcontractor" && type !== "supplier") return { message: "Choose subcontractor or supplier.", fields: { type: ["Choose subcontractor or supplier."] } };
  const body = {
    type, name: text(data, "name"), contact_name: text(data, "contact_name") || null, email: text(data, "email") || null, phone: text(data, "phone") || null,
    website: text(data, "website") || null, trade: text(data, "trade") || null, license_number: text(data, "license_number") || null,
    insurance_expires_on: day(data, "insurance_expires_on"), address: text(data, "address") || null, notes: text(data, "notes") || null,
    active: data.get("active") === "on",
  };
  let result: { data: Vendor };
  try {
    result = await crmApi(id ? `/vendors/${id}` : "/vendors", { method: id ? "PATCH" : "POST", body });
  } catch (error) { return failure(error); }
  refresh(result.data.id);
  if (!id) redirect(`/admin/vendors/${result.data.id}`);
  return { saved: true, message: "Saved." };
}

export async function deleteVendor(id: number, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/vendors/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "Receive or cancel this vendor's open orders first." };
    return failure(error, "The vendor could not be removed. Try again.");
  }
  refresh();
  redirect("/admin/vendors?saved=deleted");
}

export async function uploadVendorFile(vendor: number, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  const file = data.get("file");
  if (recordId(vendor) === null || !(file instanceof File) || !file.name || file.size > 3 * 1024 * 1024) {
    return { message: "Choose a PDF, image, Word or text file up to 3 MB." };
  }
  const body = new FormData();
  body.set("file", file);
  try {
    await crmApi(`/vendors/${vendor}/files`, { method: "POST", body });
  } catch (error) { return failure(error, "The file could not be uploaded. Try again."); }
  refresh(vendor);
  return { saved: true, message: "File added." };
}

export async function deleteVendorFile(vendor: number, file: number, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/vendors/${vendor}/files/${file}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The file could not be deleted. Try again."); }
  refresh(vendor);
  return { saved: true };
}

export async function savePurchaseOrder(id: number | null, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  const prices = data.getAll("price").map(String);
  const quantities = data.getAll("quantity");
  const descriptions = data.getAll("description");
  if (!prices.length || prices.length !== descriptions.length || prices.length !== quantities.length) return { message: "Add at least one line item." };
  const cents = prices.map(parseCents);
  if (cents.some((value) => value === null)) return { message: "Enter a valid price for each item, like 1250 or 1250.50." };
  const vendor = recordId(text(data, "vendor"));
  if (vendor === null) return { message: "Choose who the order is for.", fields: { vendor_id: ["Choose a subcontractor or supplier."] } };
  const body = {
    vendor_id: vendor, project_id: recordId(text(data, "project")), title: text(data, "title"), notes: text(data, "notes") || null,
    ordered_on: day(data, "ordered_on"), expected_on: day(data, "expected_on"), revision: id ? Number(text(data, "revision")) : undefined,
    items: cents.map((unit, index) => ({ description: descriptions[index], quantity: Number(quantities[index]), unit_cents: unit })),
  };
  let result: { data: PurchaseOrder };
  try {
    result = await crmApi(id ? `/purchase-orders/${id}` : "/purchase-orders", { method: id ? "PATCH" : "POST", body });
  } catch (error) { return failure(error); }
  refresh(vendor, result.data.id);
  if (!id) redirect(`/admin/purchase-orders/${result.data.id}`);
  return { saved: true, message: "Draft saved." };
}

export async function changePurchaseOrder(id: number, revision: number, operation: "send" | "receive" | "cancel" | "expense" | "delete", _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  if (operation === "delete" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    if (operation === "delete") await crmApi(`/purchase-orders/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    else if (operation === "expense") await crmApi(`/purchase-orders/${id}/expense`, { method: "POST", body: { revision, billable: data.get("billable") === "on" } });
    else await crmApi(`/purchase-orders/${id}/transition`, { method: "POST", body: { revision, action: operation, received_on: operation === "receive" ? day(data, "received_on") : undefined } });
  } catch (error) {
    if (operation === "expense" && error instanceof ApiError && error.status === 403) return { message: "Recording expenses also needs the sales and finance permission." };
    return failure(error);
  }
  refresh(null, id);
  if (operation === "delete") redirect("/admin/purchase-orders?saved=deleted");
  return { saved: true };
}

/** Put subcontractors or suppliers on a project, change their trade and scope, or take them off. */
export async function saveProjectVendor(project: number, link: number | null, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  const vendors = data.getAll("vendor_ids").map(Number);
  if (!link && !vendors.length) return { message: "Choose at least one subcontractor or supplier." };
  try {
    await crmApi(link ? `/projects/${project}/vendors/${link}` : `/projects/${project}/vendors`, {
      method: link ? "PATCH" : "POST",
      body: { ...(link ? {} : { vendor_ids: vendors }), trade: text(data, "trade") || null, scope: text(data, "scope") || null },
    });
  } catch (error) { return failure(error); }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true, message: link ? "Saved." : "Added to the project." };
}

export async function removeProjectVendor(project: number, link: number, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/projects/${project}/vendors/${link}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "They could not be removed. Try again."); }
  revalidatePath(`/admin/projects/${project}`);
  return { saved: true };
}

/** Add or change an entry in the purchasing item list. */
export async function savePurchasingItem(id: number | null, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  const cost = parseCents(text(data, "cost"));
  if (cost === null) return { message: "Enter the usual cost, like 38.50.", fields: { cost_cents: ["Enter the usual cost."] } };
  const body = {
    code: text(data, "code") || null, name: text(data, "name"), description: text(data, "description") || null, category: text(data, "category") || null,
    unit: text(data, "unit") || null, cost_cents: cost, vendor_id: recordId(text(data, "vendor_id")), active: id ? data.get("active") === "on" : true,
  };
  try {
    await crmApi(id ? `/purchasing-items/${id}` : "/purchasing-items", { method: id ? "PATCH" : "POST", body });
  } catch (error) { return failure(error); }
  revalidatePath("/admin/purchasing-items");
  return { saved: true, message: id ? "Saved." : "Item added." };
}

export async function deletePurchasingItem(id: number, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/purchasing-items/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The item could not be deleted. Try again."); }
  revalidatePath("/admin/purchasing-items");
  return { saved: true };
}

/** Emails the order to the vendor with its private link. A draft becomes ordered. */
export async function emailPurchaseOrder(id: number, revision: number, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  const to = text(data, "to");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { message: "Enter the vendor's email address.", fields: { to: ["Enter the vendor's email address."] } };
  try {
    await crmApi(`/purchase-orders/${id}/email`, { method: "POST", body: { revision, to, message: text(data, "message") || null } });
  } catch (error) { return failure(error, "The order could not be emailed. Try again."); }
  refresh(null, id);
  return { saved: true, message: (await getT())("Emailed to {to}.", { to }) };
}

/** The vendor, signed out, confirms they received the order. */
export async function confirmPurchaseOrder(id: number, hash: string, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  if (!Number.isSafeInteger(id) || !/^[A-Za-z0-9]{40}$/.test(hash)) return { message: "This link is not valid." };
  const name = text(data, "name");
  if (!name) return { message: "Enter your name.", fields: { name: ["Enter your name."] } };
  try {
    await crmApi(`/public/purchase-orders/${id}/${hash}/confirm`, { method: "POST", body: { name }, authenticated: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "This order was already confirmed." };
    return failure(error, "We couldn't save that. Try again.");
  }
  revalidatePath(`/purchase-order/${id}/${hash}`);
  return { saved: true, message: "Thanks! We let the team know you received the order." };
}

/** Approve or reject a subcontractor who applied through the public form. */
export async function reviewVendorApplication(id: number, decision: "approve" | "reject"): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  try {
    await crmApi(`/vendors/${id}/application`, { method: "POST", body: { decision } });
  } catch (error) { return failure(error); }
  refresh(id);
  return { saved: true, message: decision === "approve" ? "Approved. They are now an active subcontractor." : "Rejected. They stay inactive." };
}

/** A subcontractor applies through the public form. No session is used. */
export async function submitVendorApplication(_: PurchasingState, data: FormData): Promise<PurchasingState> {
  const body = new FormData();
  for (const name of ["name", "contact_name", "email", "phone", "trade", "website", "license_number", "insurance_expires_on", "address", "about", "company_fax"]) {
    const value = text(data, name);
    if (value) body.set(name, value);
  }
  const file = data.get("certificate");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) return { message: "The certificate must be 5 MB or smaller.", fields: { certificate: ["The certificate must be 5 MB or smaller."] } };
    body.set("certificate", file);
  }
  try {
    const { data: result } = await crmApi<{ data: { message: string } }>("/public/vendor-application", { method: "POST", body, authenticated: false });
    return { saved: true, message: result.message };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: "Check the highlighted fields and try again.", fields: error.fields };
    if (error instanceof ApiError && error.status === 429) return { message: "Too many tries. Wait a minute and try again." };
    return { message: "Your application could not be sent. Try again." };
  }
}

/** Turn a vendor's private portal link on or off, or email it to them. */
export async function updateVendorPortal(id: number, action: "enable" | "disable" | "email"): Promise<PurchasingState> {
  await requirePermission("purchasing.manage");
  try {
    await crmApi(`/vendors/${id}/portal`, { method: "POST", body: { action } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: "Add an email address for this vendor first." };
    return failure(error);
  }
  refresh(id);
  return { saved: true, message: { enable: "Portal link created.", disable: "Portal turned off. The old link no longer works.", email: "Portal link emailed." }[action] };
}

/** A vendor sends a document from their portal. No session is used. */
export async function uploadPortalDocument(id: number, hash: string, _: PurchasingState, data: FormData): Promise<PurchasingState> {
  if (!Number.isSafeInteger(id) || !/^[A-Za-z0-9]{40}$/.test(hash)) return { message: "This link is not valid." };
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a file to send.", fields: { file: ["Choose a file to send."] } };
  if (file.size > 5 * 1024 * 1024) return { message: "Files must be 5 MB or smaller.", fields: { file: ["Files must be 5 MB or smaller."] } };
  const body = new FormData();
  body.set("file", file);
  body.set("kind", text(data, "kind") || "other");
  const expires = day(data, "insurance_expires_on");
  if (expires && text(data, "kind") === "insurance") body.set("insurance_expires_on", expires);
  try {
    await crmApi(`/public/vendor-portal/${id}/${hash}/files`, { method: "POST", body, authenticated: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { message: "Too many uploads. Wait a minute and try again." };
    return failure(error, "The file could not be sent. Try again.");
  }
  revalidatePath(`/vendor-portal/${id}/${hash}`);
  return { saved: true, message: "Thanks! We received your document." };
}
