"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission, requireUser } from "./api";
import type { StoreState } from "./store";

const dollars = (value: FormDataEntryValue | null) => {
  const text = String(value ?? "").replace(/[$,\s]/g, "");
  if (text === "") return null;
  return /^\d{1,7}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
};

/** Adds a product, or changes the one given. */
export async function saveStoreProduct(id: number | null, _: StoreState, form: FormData): Promise<StoreState> {
  await requirePermission("sales.manage");
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return { message: "This product can't be changed." };
  const price = dollars(form.get("price")), sale = dollars(form.get("sale_price"));
  if (price === null || Number.isNaN(price)) return { message: "Enter the price in dollars, like 450 or 89.50.", fields: { price: ["Enter a price."] }, stamp: Date.now() };
  if (Number.isNaN(sale)) return { message: "Enter the sale price in dollars, or leave it empty.", fields: { sale_price: ["Enter a price."] }, stamp: Date.now() };
  const body = new FormData();
  for (const name of ["name", "category", "description", "unit", "sale_ends_on"]) body.set(name, String(form.get(name) ?? "").trim());
  body.set("price_cents", String(price));
  if (sale !== null) body.set("sale_price_cents", String(sale));
  body.set("active", form.get("active") === "yes" ? "1" : "0");
  if (form.get("remove_image") === "yes") body.set("remove_image", "1");
  const options = [];
  for (const [number, raw] of String(form.get("options") ?? "").split("\n").entries()) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^(?:(.{1,100}?):\s*)?(.{1,150}?)\s*=\s*\$?([\d,]{1,9}(?:\.\d{1,2})?)$/.exec(line);
    if (!match) return { message: (await getT())("Choice line {number} needs a price at the end, like \"Door size: 2 car garage = 2900\".", { number: number + 1 }), fields: { options: ["Check this line."] }, stamp: Date.now() };
    options.push({ group: match[1]?.trim() || null, label: match[2].trim(), price_cents: Math.round(Number(match[3].replace(/,/g, "")) * 100) });
  }
  if (options.length > 80) return { message: "A product can have up to 80 choices.", fields: { options: ["Too many."] }, stamp: Date.now() };
  body.set("options_json", JSON.stringify(options));
  const image = form.get("image");
  if (image instanceof File && image.size > 0) {
    if (image.size > 5 * 1024 * 1024) return { message: "The picture must be 5 MB or smaller.", fields: { image: ["Too large."] }, stamp: Date.now() };
    body.set("image", image);
  }
  try {
    await crmApi(id === null ? "/store/products" : `/store/products/${id}`, { method: "POST", body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields, stamp: Date.now() };
    if (error instanceof ApiError && error.status === 404) return { message: "This product is no longer here. Reload the page." };
    return { message: "That didn't save. Try again.", stamp: Date.now() };
  }
  revalidatePath("/admin/store");
  revalidatePath("/store");
  return { saved: true, message: id === null ? "Product added." : "Saved.", stamp: Date.now() };
}

export async function deleteStoreProduct(id: number, _: StoreState, form: FormData): Promise<StoreState> {
  await requirePermission("sales.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/store/products/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch {
    return { message: "The product could not be deleted. Try again." };
  }
  revalidatePath("/admin/store");
  revalidatePath("/store");
  return { saved: true };
}

/** A customer orders from the portal. The order becomes an invoice, which opens next so they can pay. */
export async function placeStoreOrder(_: StoreState, form: FormData): Promise<StoreState> {
  await requireUser("customer");
  const items: { product_id: number; option_id: number | null; quantity: number }[] = [];
  for (const [key, value] of form.entries()) {
    const match = /^qty\.(\d{1,12})$/.exec(key);
    const quantity = Number(value);
    const option = match ? String(form.get(`opt.${match[1]}`) ?? "") : "";
    if (match && Number.isInteger(quantity) && quantity > 0) items.push({ product_id: Number(match[1]), option_id: /^\d{1,12}$/.test(option) ? Number(option) : null, quantity: Math.min(quantity, 99) });
  }
  if (items.length === 0) return { message: "Add at least one service to your order.", stamp: Date.now() };
  if (items.length > 30) return { message: "An order can hold up to 30 different services.", stamp: Date.now() };
  let invoice: number;
  try {
    const { data } = await crmApi<{ data: { invoice_id: number } }>("/portal/store/orders", { method: "POST", body: { items, notes: String(form.get("notes") ?? "").trim().slice(0, 1000) } });
    invoice = data.invoice_id;
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: ["No longer for sale.", "No longer offered."].includes(Object.values(error.fields).flat()[0] ?? "") ? "Something in your order is no longer for sale. Reload the page and try again." : "Check your order and try again.", stamp: Date.now() };
    if (error instanceof ApiError && error.status === 403) return { message: "Your account can't order online yet. Contact us and we'll turn it on.", stamp: Date.now() };
    if (error instanceof ApiError && error.status === 429) return { message: "Too many orders at once. Wait a minute and try again.", stamp: Date.now() };
    return { message: "Your order didn't go through. Try again.", stamp: Date.now() };
  }
  revalidatePath("/portal/documents");
  redirect(`/portal/documents/${invoice}?ordered=1`);
}
