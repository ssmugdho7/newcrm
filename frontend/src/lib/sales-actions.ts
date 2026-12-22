"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, getT, requireAdmin, requirePermission } from "./api";
import { companyLogoMaxBytes, companyLogoTypes, parseCents, parseSignedCents, paymentMethods, type SalesDocument } from "./sales";

export type SalesState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

function salesError(error: unknown): SalesState {
  if (error instanceof ApiError && error.status === 409) return { message: "The document changed or can't do that right now. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the document fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to sales and finance." };
  return { message: "The change could not be saved. Try again." };
}

function refresh(id?: number) {
  revalidatePath("/admin/sales");
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  revalidatePath("/portal/documents");
  if (id) {
    revalidatePath(`/admin/sales/${id}`);
    revalidatePath(`/portal/documents/${id}`);
  }
  revalidatePath("/admin/trash");
}

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const day = (data: FormData, name: string) => /^\d{4}-\d{2}-\d{2}$/.test(text(data, name)) ? text(data, name) : null;

/** A line's taxes from the editor's hidden field; anything malformed is dropped and the API validates the rest. */
function parseLineTaxes(raw: string | undefined): { name: string; rate_milli: number }[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((tax): tax is { name: string; rate_milli: number } => typeof tax?.name === "string" && Number.isInteger(tax?.rate_milli)).slice(0, 3)
      .map((tax) => ({ name: tax.name.slice(0, 60), rate_milli: tax.rate_milli }));
  } catch { return []; }
}

export async function saveSalesDocument(id: number | null, _: SalesState, data: FormData): Promise<SalesState> {
  await requirePermission("sales.manage");
  const prices = data.getAll("price").map(String);
  const quantities = data.getAll("quantity");
  const descriptions = data.getAll("description");
  if (!prices.length || prices.length !== descriptions.length || prices.length !== quantities.length) return { message: "Add at least one line item." };
  const cents = prices.map(parseCents);
  if (cents.some((value) => value === null)) return { message: "Enter a valid price for each item, like 1250 or 1250.50." };
  const lineTaxes = data.getAll("line_taxes").map(String);
  if (quantities.some((value) => !/^\d{1,6}(\.\d{1,2})?$/.test(String(value).trim()))) return { message: "Enter each quantity as a number with up to two decimals, like 2.5." };
  const items = cents.map((unit, index) => ({ description: descriptions[index], quantity: Number(quantities[index]), unit_cents: unit, taxes: parseLineTaxes(lineTaxes[index]) }));
  const percentDiscount = text(data, "discount_type") === "percent";
  const discountText = text(data, "discount");
  const discount = percentDiscount ? 0 : discountText ? parseCents(discountText) : 0;
  if (discount === null) return { message: "Enter the discount as an amount, like 250 or 250.00.", fields: { discount_cents: ["Enter an amount, like 250.00."] } };
  const discountPercent = percentDiscount && discountText ? Number(discountText) : 0;
  if (percentDiscount && (!/^\d{1,3}(\.\d{1,2})?$/.test(discountText || "0") || discountPercent > 100)) return { message: "Enter the discount as a percentage between 0 and 100, like 10.", fields: { discount_percent_bp: ["Enter a percentage between 0 and 100, like 10."] } };
  const hasLineTaxes = items.some((item) => item.taxes.length > 0);
  const taxText = hasLineTaxes ? "" : text(data, "tax_rate");
  const taxRate = taxText ? Number(taxText) : 0;
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50 || !/^\d{1,2}(\.\d{1,2})?$/.test(taxText || "0")) return { message: "Enter a tax rate between 0 and 50%.", fields: { tax_basis_points: ["Enter a rate between 0 and 50, like 8.25."] } };
  const recurrence = ["monthly", "quarterly", "yearly"].includes(text(data, "recurrence")) ? text(data, "recurrence") : null;
  const adjustment = parseSignedCents(text(data, "adjustment"));
  if (adjustment === null) return { message: "Enter the adjustment as an amount, like 25 or −25.", fields: { adjustment_cents: ["Enter an amount, like 25.00 or −25.00."] } };
  const scheduleLabels = data.getAll("schedule_label").map(String);
  const scheduleTypes = data.getAll("schedule_type").map(String);
  const scheduleValues = data.getAll("schedule_percent").map(String);
  const scheduleDays = data.getAll("schedule_days").map(String);
  let schedule: { label: string; percent_bp?: number; amount_cents?: number; due_days: number | null }[] | null = null;
  if (data.get("split") === "on" && scheduleLabels.length) {
    const fixed = (index: number) => scheduleTypes[index] === "amount";
    const badValue = scheduleValues.some((value, index) => fixed(index) ? !(parseCents(value.trim()) ?? 0) : !/^\d{1,3}(\.\d{1,2})?$/.test(value.trim()));
    if (badValue || scheduleDays.some((value) => value.trim() !== "" && !/^\d{1,4}$/.test(value.trim()))) {
      return { message: "Give each instalment a percentage, like 30, or a fixed amount, like 2500, and days after the issue date (or leave days blank).", fields: { schedule: ["Check the instalments."] } };
    }
    schedule = scheduleLabels.map((label, index) => ({
      label: label.trim(),
      ...(fixed(index) ? { amount_cents: parseCents(scheduleValues[index].trim()) ?? 0 } : { percent_bp: Math.round(Number(scheduleValues[index]) * 100) }),
      due_days: scheduleDays[index]?.trim() ? Number(scheduleDays[index]) : null,
    }));
  }
  let result: { data: SalesDocument };
  try {
    result = await crmApi(id ? `/sales/documents/${id}` : "/sales/documents", {
      method: id ? "PATCH" : "POST",
      body: {
        title: data.get("title"), notes: data.get("notes"), items,
        issue_date: day(data, "issue_date"), due_date: day(data, "due_date"),
        discount_cents: discount, discount_percent_bp: Math.round(discountPercent * 100), adjustment_cents: adjustment, tax_basis_points: Math.round(taxRate * 100),
        recurrence, recurrence_ends_on: recurrence ? day(data, "recurrence_ends_on") : null, schedule,
        ...(id ? { revision: Number(data.get("revision")) } : { kind: data.get("kind"), customer_account_id: Number(data.get("customer")) }),
      },
    });
  } catch (error) { return salesError(error); }
  refresh(result.data.id);
  if (!id) redirect(`/admin/sales/${result.data.id}`);
  return { saved: true, message: "Draft saved." };
}

export async function changeSalesDocument(id: number, revision: number, operation: "publish" | "void" | "delete", _: SalesState, data: FormData): Promise<SalesState> {
  await requirePermission("sales.manage");
  if (operation === "delete" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    if (operation === "delete") await crmApi(`/sales/documents/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    else await crmApi(`/sales/documents/${id}/transition`, { method: "POST", body: { revision, action: operation, notify: operation === "publish" && data.get("notify") === "on" } });
  } catch (error) { return salesError(error); }
  refresh(id);
  if (operation === "delete") redirect("/admin/sales");
  return { saved: true };
}

export async function emailSalesDocument(id: number): Promise<SalesState> {
  await requirePermission("sales.manage");
  let result: { data: { sent: number } };
  try {
    result = await crmApi(`/sales/documents/${id}/send`, { method: "POST" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "No contact on this account can receive it. Check their portal access and invoice or estimate rights." };
    if (error instanceof ApiError && error.status === 429) return { message: "That was sent a lot just now. Wait a minute and try again." };
    return salesError(error);
  }
  refresh(id);
  return { saved: true, message: (await getT())(result.data.sent === 1 ? "Emailed to {count} contact." : "Emailed to {count} contacts.", { count: result.data.sent }) };
}

export async function convertEstimate(id: number): Promise<SalesState> {
  await requirePermission("sales.manage");
  let invoice: { data: SalesDocument };
  try {
    invoice = await crmApi(`/sales/documents/${id}/convert`, { method: "POST" });
  } catch (error) { return salesError(error); }
  refresh(id);
  redirect(`/admin/sales/${invoice.data.id}`);
}

export async function stopRecurring(id: number, revision: number): Promise<SalesState> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/sales/documents/${id}/stop-recurring`, { method: "POST", body: { revision } });
  } catch (error) { return salesError(error); }
  refresh(id);
  redirect(`/admin/sales/${id}?saved=stopped`);
}

export async function recordPayment(id: number, _: SalesState, data: FormData): Promise<SalesState> {
  await requirePermission("sales.manage");
  const amount = parseCents(text(data, "amount"));
  if (!amount) return { message: "Enter the amount received.", fields: { amount_cents: ["Enter an amount, like 1500.00."] } };
  const method = text(data, "method");
  if (!(method in paymentMethods)) return { message: "Choose how it was paid." };
  try {
    await crmApi(`/sales/documents/${id}/payments`, { method: "POST", body: {
      amount_cents: amount, paid_on: day(data, "paid_on"), method, reference: text(data, "reference") || null, note: text(data, "note") || null,
    } });
  } catch (error) { return salesError(error); }
  refresh(id);
  return { saved: true, message: "Payment recorded." };
}

export async function removePayment(documentId: number, paymentId: number): Promise<SalesState> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/sales/payments/${paymentId}`, { method: "DELETE" });
  } catch (error) { return salesError(error); }
  refresh(documentId);
  return { saved: true, message: "Payment removed." };
}

export async function applyCredit(id: number, _: SalesState, data: FormData): Promise<SalesState> {
  await requirePermission("sales.manage");
  const amount = parseCents(text(data, "amount"));
  const invoice = Number(text(data, "invoice"));
  if (!invoice) return { message: "Choose an invoice.", fields: { invoice_id: ["Choose an invoice."] } };
  if (!amount) return { message: "Enter an amount, like 150.00.", fields: { amount_cents: ["Enter an amount, like 150.00."] } };
  try {
    await crmApi(`/sales/documents/${id}/apply-credit`, { method: "POST", body: { invoice_id: invoice, amount_cents: amount } });
  } catch (error) { return salesError(error); }
  refresh(id);
  refresh(invoice);
  return { saved: true, message: "Credit applied to the invoice." };
}

const settingsError = (error: unknown): SalesState => {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? error.message ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "Only administrators can change these settings." };
  return { message: "The change could not be saved. Try again." };
};

/** Add a tax rate (id null) or rename, change or archive one. Administrators only; the API checks too. */
export async function saveTaxRate(id: number | null, _: SalesState, data: FormData): Promise<SalesState> {
  await requireAdmin();
  const name = text(data, "name");
  const rate = text(data, "rate");
  if (!name) return { message: "Name the tax, like State sales tax.", fields: { name: ["Enter a name."] } };
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(rate) || Number(rate) > 100) return { message: "Enter the rate as a percentage between 0 and 100, like 8.875.", fields: { rate_milli: ["Enter a rate like 8.875."] } };
  try {
    await crmApi(id ? `/sales/settings/taxes/${id}` : "/sales/settings/taxes", {
      method: id ? "PATCH" : "POST",
      body: { name, rate_milli: Math.round(Number(rate) * 1000), ...(id ? { archived: data.get("archived") === "on" } : {}) },
    });
  } catch (error) { return settingsError(error); }
  revalidatePath("/admin/sales/settings");
  return { saved: true, message: id ? "Tax saved." : "Tax added." };
}

/** Business details and logo printed on PDFs. Administrators only; the API checks too. */
export async function saveCompany(_: SalesState, data: FormData): Promise<SalesState> {
  await requireAdmin();
  const input = new FormData();
  for (const key of ["name", "address", "phone", "email", "website", "tax_id"]) input.set(key, text(data, key));
  const logo = data.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (!companyLogoTypes.includes(logo.type) || logo.size > companyLogoMaxBytes) return { message: "Choose a PNG or JPEG logo up to 300 KB.", fields: { logo: ["Choose a PNG or JPEG up to 300 KB."] } };
    input.set("logo", logo);
  } else if (data.get("remove_logo") === "on") {
    input.set("remove_logo", "1");
  }
  try {
    await crmApi("/sales/settings/company", { method: "POST", body: input });
  } catch (error) { return settingsError(error); }
  revalidatePath("/admin/sales/settings");
  return { saved: true, message: "Company details saved. New PDFs use them." };
}

/** Paper, type size, heading colour, status, page numbers, footer and signing record placement for every PDF. */
export async function savePdfLayout(_: SalesState, data: FormData): Promise<SalesState> {
  await requireAdmin();
  const color = text(data, "heading_color");
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) return { message: "Pick a colour like #245BA0, or leave it empty for the brand colour.", fields: { heading_color: ["Enter a colour like #245BA0."] } };
  const footer = String(data.get("footer") ?? "").trim();
  if (footer.length > 300) return { message: "Keep the footer to 300 characters.", fields: { footer: ["Keep it to 300 characters."] } };
  const body = {
    paper: text(data, "paper"), orientation: text(data, "orientation"), font_size: text(data, "font_size"), heading_color: color || null,
    show_status: data.get("show_status") === "on", page_numbers: data.get("page_numbers") === "on", footer: footer || null, signing_record: text(data, "signing_record"),
  };
  try {
    await crmApi("/sales/settings/pdf-layout", { method: "PUT", body });
  } catch (error) { return settingsError(error); }
  revalidatePath("/admin/sales/settings");
  return { saved: true, message: "PDF layout saved. Every PDF downloaded from now on uses it." };
}

export async function saveNumbering(_: SalesState, data: FormData): Promise<SalesState> {
  await requireAdmin();
  const numbering: Record<string, { prefix: string; next_number: number; padding: number; format: string }> = {};
  for (const kind of ["estimate", "invoice", "credit_note"]) {
    const next = text(data, `${kind}_next`);
    const padding = text(data, `${kind}_padding`);
    if (!/^\d{1,9}$/.test(next) || Number(next) < 1) return { message: "Enter each next number as a whole number, 1 or more.", fields: { [`numbering.${kind}.next_number`]: ["Enter a whole number."] } };
    if (!/^\d{1,2}$/.test(padding) || Number(padding) > 10) return { message: "Padding is the number of digits, from 0 to 10.", fields: { [`numbering.${kind}.padding`]: ["Enter 0 to 10."] } };
    numbering[kind] = { prefix: String(data.get(`${kind}_prefix`) ?? "").slice(0, 20), next_number: Number(next), padding: Number(padding), format: text(data, `${kind}_format`) };
  }
  try {
    await crmApi("/sales/settings/numbering", { method: "PUT", body: { numbering } });
  } catch (error) { return settingsError(error); }
  revalidatePath("/admin/sales/settings");
  return { saved: true, message: "Numbering saved. New documents use it from now on." };
}
