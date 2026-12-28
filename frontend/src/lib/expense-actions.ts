"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requireAdmin, requirePermission } from "./api";
import type { ImportResult, ImportState } from "./lead-import-actions";
import { parseCents, type LineTax } from "./sales";

export type ExpenseState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const id = (data: FormData, name: string) => /^\d{1,15}$/.test(text(data, name)) ? Number(text(data, name)) : null;
const count = (data: FormData, name: string) => /^\d{1,3}$/.test(text(data, name)) ? Number(text(data, name)) : null;

function failure(error: unknown, fallback: string): ExpenseState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
  if (error instanceof ApiError && error.status === 409) return { message: error.reason || fallback };
  if (error instanceof ApiError && error.status === 404) return { message: "This expense is no longer available." };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to do that." };
  return { message: fallback };
}

function refresh() {
  revalidatePath("/admin/expenses", "layout");
  revalidatePath("/admin/reports");
}

/** "Name|8875", as the form's tax lists hold it. */
function taxes(data: FormData): LineTax[] {
  return data.getAll("tax").flatMap((value) => {
    const [, name, rate] = /^(.{1,60})\|(\d{1,6})$/.exec(String(value)) ?? [];
    return name ? [{ name, rate_milli: Number(rate) }] : [];
  }).slice(0, 2);
}

export async function saveExpense(expenseId: number | null, _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requirePermission("sales.manage");
  const amount = parseCents(text(data, "amount"));
  if (!amount) return { message: "Enter the amount spent.", fields: { amount_cents: ["Enter an amount, like 149.99."] } };
  if (!text(data, "category")) return { message: "Choose a category.", fields: { category: ["Choose a category."] } };
  const repeat = count(data, "repeat_every");
  const body = {
    category: text(data, "category"), title: text(data, "title"), vendor: text(data, "vendor") || null, amount_cents: amount, spent_on: text(data, "spent_on"),
    billable: data.get("billable") === "on", notes: text(data, "notes") || null, reference: text(data, "reference") || null, payment_method: text(data, "payment_method") || null,
    customer_account_id: id(data, "customer"), project_id: id(data, "project"), paid_from_account_id: id(data, "paid_with"),
    taxes: taxes(data), tax_included: text(data, "tax_included") !== "no",
    repeat_every: repeat, repeat_unit: repeat ? text(data, "repeat_unit") : null, repeat_cycles: repeat ? count(data, "repeat_cycles") : null, repeat_invoice: Boolean(repeat) && data.get("repeat_invoice") === "on",
  };
  let saved: number;
  try {
    ({ data: { id: saved } } = await crmApi<{ data: { id: number } }>(expenseId ? `/expenses/${expenseId}` : "/expenses", { method: expenseId ? "PATCH" : "POST", body }));
  } catch (error) { return failure(error, "The expense could not be saved. Try again."); }
  // The expense is there, so a receipt that doesn't go through is only missing: the page says so and takes it again.
  let missing = false;
  for (const file of data.getAll("receipts")) {
    if (!(file instanceof File) || !file.name || file.size === 0) continue;
    const upload = new FormData();
    upload.set("file", file);
    await crmApi(`/records/expense/${saved}/files`, { method: "POST", body: upload }).catch(() => { missing = true; });
  }
  refresh();
  redirect(`/admin/expenses/${saved}?saved=${missing ? "no_receipt" : expenseId ? "updated" : "added"}`);
}

export async function deleteExpense(expenseId: number, state: ExpenseState, data: FormData): Promise<ExpenseState> {
  const result = await deleteExpenses([expenseId], state, data);
  if (result.saved) redirect("/admin/expenses?saved=deleted");
  return result;
}

export async function deleteExpenses(ids: number[], _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requirePermission("sales.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  const result = await inBulk({ ids: ids.slice(0, 500), delete: true, confirmation: "DELETE" });
  if (result.saved) revalidatePath("/admin/trash");
  return result;
}

export async function changeExpenses(ids: number[], _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requirePermission("sales.manage");
  const body = {
    ...(text(data, "category") ? { category: text(data, "category") } : {}), ...(text(data, "payment_method") ? { payment_method: text(data, "payment_method") } : {}),
    ...(id(data, "paid_with") ? { paid_from_account_id: id(data, "paid_with") } : {}), ...(text(data, "billable") ? { billable: text(data, "billable") === "yes" } : {}),
  };
  if (!Object.keys(body).length) return { message: "Choose what to change." };
  return inBulk({ ids: ids.slice(0, 500), ...body });
}

async function inBulk(body: Record<string, unknown>): Promise<ExpenseState> {
  let kept: number;
  try {
    ({ data: { kept } } = await crmApi<{ data: { changed: number; kept: number } }>("/expenses/bulk", { method: "POST", body }));
  } catch (error) { return failure(error, "The change could not be saved. Try again."); }
  refresh();
  if (kept) return { message: (await getT())(kept === 1 ? "1 stayed as it was, because it is on an invoice." : "{count} stayed as they were, because they are on an invoice.", { count: kept }) };
  return { saved: true };
}

/** Starts a draft invoice of a billable expense and opens it. */
export async function invoiceExpense(expenseId: number): Promise<ExpenseState> {
  await requirePermission("sales.manage");
  let invoice: number;
  try {
    ({ data: { id: invoice } } = await crmApi<{ data: { id: number } }>(`/expenses/${expenseId}/invoice`, { method: "POST" }));
  } catch (error) { return failure(error, "The invoice could not be made. Try again."); }
  refresh();
  revalidatePath("/admin/invoices");
  redirect(`/admin/sales/${invoice}/edit`);
}

export async function importExpenses(_: ImportState, data: FormData): Promise<ImportState> {
  await requirePermission("sales.manage");
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a CSV file." };
  if (file.size > 2 * 1024 * 1024) return { message: "The file can be up to 2 MB (about 2,000 rows)." };
  const body = new FormData(), check = data.get("intent") !== "import";
  body.set("file", file);
  body.set("category", text(data, "category"));
  body.set("dry_run", check ? "1" : "0");
  try {
    const { data: result } = await crmApi<{ data: ImportResult }>("/expenses/import", { method: "POST", body });
    if (!check) refresh();
    return { result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields)[0]?.[0] || error.reason || "The file needs Date, Amount and Name columns and at most 2,000 rows. Save the spreadsheet as CSV and try again." };
    if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to do that." };
    return { message: "The file could not be imported. Try again." };
  }
}

export async function saveExpenseCategory(categoryId: number | null, _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requireAdmin();
  try {
    await crmApi(categoryId ? `/expense-categories/${categoryId}` : "/expense-categories", { method: categoryId ? "PATCH" : "POST", body: { name: text(data, "name") } });
  } catch (error) { return failure(error, "The category could not be saved. Try again."); }
  refresh();
  revalidatePath("/admin/expense-categories");
  return { saved: true };
}

export async function removeExpenseCategory(categoryId: number, _: ExpenseState, data: FormData): Promise<ExpenseState> {
  await requireAdmin();
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/expense-categories/${categoryId}`, { method: "DELETE" });
  } catch (error) { return failure(error, "The category could not be removed. Try again."); }
  refresh();
  revalidatePath("/admin/expense-categories");
  return { saved: true };
}

export async function orderExpenseCategories(ids: number[]): Promise<ExpenseState> {
  await requireAdmin();
  try {
    await crmApi("/expense-categories/order", { method: "PUT", body: { ids } });
  } catch (error) { return failure(error, "The change could not be saved. Try again."); }
  refresh();
  revalidatePath("/admin/expense-categories");
  return { saved: true };
}
