"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import type { SalesDocument } from "./sales";

type State = { message?: string; saved?: boolean };
function salesError(error: unknown): State {
  if (error instanceof ApiError && error.status === 409) return { message: "The document changed. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the document fields and try again." };
  return { message: "The document could not be saved. Try again." };
}

function refresh(id: number) {
  revalidatePath("/admin/sales");
  revalidatePath(`/admin/sales/${id}`);
  revalidatePath("/portal/documents");
  revalidatePath(`/portal/documents/${id}`);
  revalidatePath("/admin/trash");
}

export async function saveSalesDocument(id: number | null, _: State, data: FormData): Promise<State> {
  await requirePermission("sales.manage");
  const prices = data.getAll("price").map(String);
  const quantities = data.getAll("quantity");
  const descriptions = data.getAll("description");
  if (!prices.length || prices.length !== descriptions.length || prices.length !== quantities.length ||
      prices.some((price) => !/^\d{1,8}(\.\d{1,2})?$/.test(price))) return { message: "Enter a valid price for each item." };
  const items = prices.map((price, index) => {
    const [dollars, cents = ""] = price.split(".");
    return { description: descriptions[index], quantity: Number(quantities[index]), unit_cents: Number(dollars) * 100 + Number(cents.padEnd(2, "0")) };
  });
  let result: { data: SalesDocument };
  try {
    result = await crmApi(id ? `/sales/documents/${id}` : "/sales/documents", {
      method: id ? "PATCH" : "POST",
      body: { title: data.get("title"), notes: data.get("notes"), items,
        ...(id ? { revision: Number(data.get("revision")) } : { kind: data.get("kind"), customer_account_id: Number(data.get("customer")) }) },
    });
  } catch (error) { return salesError(error); }
  refresh(result.data.id);
  if (!id) redirect(`/admin/sales/${result.data.id}`);
  return { saved: true, message: "Draft saved." };
}

export async function changeSalesDocument(id: number, revision: number, operation: "publish" | "void" | "delete", _: State, data: FormData): Promise<State> {
  await requirePermission("sales.manage");
  if (operation === "delete" && data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    if (operation === "delete") await crmApi(`/sales/documents/${id}`, { method: "DELETE", body: { revision, confirmation: "DELETE" } });
    else await crmApi(`/sales/documents/${id}/transition`, { method: "POST", body: { revision, action: operation } });
  } catch (error) { return salesError(error); }
  refresh(id);
  if (operation === "delete") redirect("/admin/sales");
  return { saved: true };
}
