"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { parseCents, type SalesForm, type SalesSummary } from "./types";

function failure(error: unknown): SalesForm {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: "The document changed or no longer supports that action. Refresh and try again." };
    if (error.status === 401) redirect("/admin/sign-in");
    if (error.status === 404) return { message: "This document is no longer available." };
  }
  return { message: "Could not save this change. Try again." };
}

function refresh() {
  revalidatePath("/admin/sales");
  revalidatePath("/portal/documents");
  revalidatePath("/admin/trash");
}

export async function saveSalesDraft(id: number | null, revision: number | null, _: SalesForm, form: FormData): Promise<SalesForm> {
  await requirePermission("sales.manage");
  const descriptions = form.getAll("description");
  const quantities = form.getAll("quantity");
  const prices = form.getAll("unit_price");
  const fields: Record<string, string[]> = {};
  const items = descriptions.map((description, idx) => {
    const unitCents = typeof prices[idx] === "string" ? parseCents(prices[idx]) : null;
    if (unitCents === null) fields[`items.${idx}.unit_cents`] = ["Enter a price with up to two decimal places."];
    return { description, quantity: quantities[idx], unit_cents: unitCents };
  });
  if (Object.keys(fields).length) return { fields, message: "Check the item prices." };
  const body = {
    title: form.get("title"), notes: form.get("notes"), items,
    ...(id === null ? { customer_account_id: form.get("customer"), kind: form.get("kind") } : { revision }),
  };
  let saved: SalesSummary;
  try {
    const path = id === null ? "/sales/documents" : `/sales/documents/${id}`;
    saved = (await crmApi<{ data: SalesSummary }>(path, { method: id === null ? "POST" : "PATCH", body })).data;
  } catch (error) {
    return failure(error);
  }
  refresh();
  redirect(`/admin/sales/${saved.id}?saved=draft`);
}

export async function transitionSalesDocument(id: number, revision: number, action: "publish" | "void"): Promise<SalesForm> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/sales/documents/${id}/transition`, { method: "POST", body: { revision, action } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  redirect(`/admin/sales/${id}?saved=${action}`);
}

export async function trashSalesDraft(id: number, revision: number, _: SalesForm, form: FormData): Promise<SalesForm> {
  await requirePermission("sales.manage");
  const confirmation = form.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/sales/documents/${id}`, { method: "DELETE", body: { confirmation, revision } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  redirect("/admin/sales?trashed=1");
}
