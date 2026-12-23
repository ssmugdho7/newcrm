"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import { expenseCategories } from "./finance";
import { parseCents } from "./sales";

export type ExpenseState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const id = (data: FormData, name: string) => /^\d{1,15}$/.test(text(data, name)) ? Number(text(data, name)) : null;

export async function saveExpense(expenseId: number | null, _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requirePermission("sales.manage");
  const amount = parseCents(text(data, "amount"));
  if (!amount) return { message: "Enter the amount spent.", fields: { amount_cents: ["Enter an amount, like 149.99."] } };
  const category = text(data, "category");
  if (!(category in expenseCategories)) return { message: "Choose a category.", fields: { category: ["Choose a category."] } };
  const body = {
    category, title: text(data, "title"), vendor: text(data, "vendor") || null, amount_cents: amount, spent_on: text(data, "spent_on"),
    billable: data.get("billable") === "on", notes: text(data, "notes") || null,
    customer_account_id: id(data, "customer"), project_id: id(data, "project"), paid_from_account_id: id(data, "paid_with"),
  };
  try {
    await crmApi(expenseId ? `/expenses/${expenseId}` : "/expenses", { method: expenseId ? "PATCH" : "POST", body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error instanceof ApiError && error.status === 404) return { message: "This expense is no longer available." };
    return { message: "The expense could not be saved. Try again." };
  }
  revalidatePath("/admin/expenses");
  revalidatePath("/admin/reports");
  redirect(`/admin/expenses?saved=${expenseId ? "updated" : "added"}`);
}

export async function deleteExpense(expenseId: number, _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/expenses/${expenseId}`, { method: "DELETE" });
  } catch {
    return { message: "The expense could not be removed. Try again." };
  }
  revalidatePath("/admin/expenses");
  revalidatePath("/admin/reports");
  revalidatePath("/admin/trash");
  redirect("/admin/expenses?saved=deleted");
}
