"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission } from "./api";
import { parseCents, parseSignedCents } from "./sales";

export type ExtrasState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; stamp?: number };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const id = (raw: string) => /^\d{1,15}$/.test(raw) ? Number(raw) : null;
const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The API's own 422 wording is shown; other failures get a fixed message for their status. */
function failure(error: unknown, conflict: string, fallback = "That didn't save. Try again."): ExtrasState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: conflict };
    if (error.status === 403) return { message: "You can see the books but not change them. Ask an administrator for the accounting grant." };
    if (error.status === 404) return { message: "It's no longer there. Reload the page." };
  }
  return { message: fallback };
}

function refresh() {
  revalidatePath("/admin/accounting", "layout");
}

// ----- Checks -------------------------------------------------------------------------------

export async function saveCheck(checkId: number | null, _: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  if (checkId !== null && !validId(checkId)) return { message: "That check isn't available." };
  const date = text(data, "check_date");
  if (!isDay(date)) return { message: "Choose the check date.", fields: { check_date: ["Choose the check date."] } };
  const payee = text(data, "payee");
  if (!payee) return { message: "Who is the check to?", fields: { payee: ["Who is the check to?"] } };
  const numberRaw = text(data, "check_number");
  if (numberRaw && !/^\d{1,9}$/.test(numberRaw)) return { message: "Check numbers are whole numbers.", fields: { check_number: ["Use a whole number, like 1001."] } };
  const accounts = data.getAll("line_account").map(String), amounts = data.getAll("line_amount").map(String), notes = data.getAll("line_description").map(String);
  const lines = [];
  for (let index = 0; index < Math.min(accounts.length, 30); index++) {
    const amountRaw = (amounts[index] ?? "").trim();
    if (!accounts[index] && !amountRaw) continue;
    const cents = parseCents(amountRaw);
    if (!cents) return { message: (await getT())("Line {number}: enter an amount like 125.50.", { number: index + 1 }) };
    lines.push({ account_id: id(accounts[index]), amount_cents: cents, description: (notes[index] ?? "").trim().slice(0, 255) || null });
  }
  if (!lines.length) return { message: "Say what the check pays for: choose an account and an amount." };
  const body = {
    ledger_account_id: id(text(data, "ledger_account_id")), check_number: numberRaw ? Number(numberRaw) : null, check_date: date, payee: payee.slice(0, 150),
    vendor_id: id(text(data, "vendor_id")), payee_address: text(data, "payee_address").slice(0, 500) || null, memo: text(data, "memo").slice(0, 255) || null, lines,
  };
  let saved: { data: { id: number } };
  try {
    saved = await crmApi<{ data: { id: number } }>(checkId ? `/accounting/checks/${checkId}` : "/accounting/checks", { method: checkId ? "PUT" : "POST", body });
  } catch (error) { return failure(error, "This check is void, or it cleared in a finished reconciliation. Undo that reconciliation first."); }
  refresh();
  redirect(`/admin/accounting/checks/${saved.data.id}?saved=${checkId ? "updated" : "written"}`);
}

export async function voidCheck(checkId: number, _: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  if (!validId(checkId)) return { message: "That check isn't available." };
  try {
    await crmApi(`/accounting/checks/${checkId}/void`, { method: "POST" });
  } catch (error) { return failure(error, "This check is already void, or it cleared in a finished reconciliation. Undo that reconciliation first.", "The check could not be voided. Try again."); }
  refresh();
  redirect(`/admin/accounting/checks/${checkId}?saved=voided`);
}

// ----- Reconciliation -----------------------------------------------------------------------

export async function startReconciliation(_: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  const date = text(data, "statement_date");
  if (!isDay(date)) return { message: "Choose the statement's end date.", fields: { statement_date: ["Choose the statement's end date."] } };
  const balance = parseSignedCents(text(data, "statement_balance"));
  if (balance === null || !text(data, "statement_balance")) return { message: "Enter the statement's ending balance, like 4,250.00.", fields: { statement_balance_cents: ["Enter the ending balance."] } };
  let saved: { data: { id: number } };
  try {
    saved = await crmApi<{ data: { id: number } }>("/accounting/reconciliations", { method: "POST", body: { account_id: id(text(data, "account_id")), statement_date: date, statement_balance_cents: balance } });
  } catch (error) { return failure(error, "This account already has a reconciliation in progress. Open it from the list to finish or undo it."); }
  refresh();
  redirect(`/admin/accounting/reconcile/${saved.data.id}`);
}

function reconcileBody(data: FormData): { body?: Record<string, unknown>; error?: ExtrasState } {
  const date = text(data, "statement_date");
  if (!isDay(date)) return { error: { message: "Choose the statement's end date." } };
  const balance = parseSignedCents(text(data, "statement_balance"));
  if (balance === null || !text(data, "statement_balance")) return { error: { message: "Enter the statement's ending balance, like 4,250.00." } };
  const cleared = data.getAll("cleared").map(String).map(id).filter(validId).slice(0, 2000);
  return { body: { statement_date: date, statement_balance_cents: balance, cleared } };
}

export async function saveReconciliation(reconciliationId: number, _: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  if (!validId(reconciliationId)) return { message: "That reconciliation isn't available." };
  const { body, error } = reconcileBody(data);
  if (error) return error;
  try {
    await crmApi(`/accounting/reconciliations/${reconciliationId}`, { method: "PATCH", body });
  } catch (failed) { return failure(failed, "This reconciliation is already finished. Reload the page."); }
  refresh();
  if (data.get("intent") !== "finish") return { saved: true, message: "Saved. You can come back and finish later.", stamp: Date.now() };
  try {
    await crmApi(`/accounting/reconciliations/${reconciliationId}/finish`, { method: "POST" });
  } catch (failed) { return failure(failed, "This reconciliation is already finished. Reload the page."); }
  refresh();
  redirect(`/admin/accounting/reconcile/${reconciliationId}?saved=finished`);
}

export async function undoReconciliation(reconciliationId: number, _: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  if (!validId(reconciliationId)) return { message: "That reconciliation isn't available." };
  try {
    await crmApi(`/accounting/reconciliations/${reconciliationId}`, { method: "DELETE" });
  } catch (error) { return failure(error, "Undo this account's later reconciliations first, newest first.", "The reconciliation could not be undone. Try again."); }
  refresh();
  redirect("/admin/accounting/reconcile?saved=undone");
}

// ----- Budgets ------------------------------------------------------------------------------

export async function createBudget(_: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  const name = text(data, "name");
  if (!name) return { message: "Name the budget.", fields: { name: ["Name the budget."] } };
  const year = Number(text(data, "year"));
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return { message: "Choose the year.", fields: { year: ["Choose the year."] } };
  let saved: { data: { id: number } };
  try {
    saved = await crmApi<{ data: { id: number } }>("/accounting/budgets", { method: "POST", body: { name: name.slice(0, 120), year, fill: text(data, "fill") === "last_year" ? "last_year" : "blank" } });
  } catch (error) { return failure(error, "That isn't possible right now."); }
  refresh();
  redirect(`/admin/accounting/budgets/${saved.data.id}?edit=1`);
}

export async function saveBudget(budgetId: number, _: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  if (!validId(budgetId)) return { message: "That budget isn't available." };
  const name = text(data, "name");
  if (!name) return { message: "Name the budget.", fields: { name: ["Name the budget."] } };
  const amounts: Record<string, number[]> = {};
  for (const raw of data.getAll("account_ids").map(String).slice(0, 500)) {
    const account = id(raw);
    if (!account) continue;
    const months = [];
    for (let month = 0; month < 12; month++) {
      const value = text(data, `amount[${account}][${month}]`);
      const cents = value ? parseCents(value) : 0;
      if (cents === null) return { message: (await getT())("Enter amounts like 1,250.00 (month {month} of one account isn't).", { month: month + 1 }) };
      months.push(cents);
    }
    amounts[String(account)] = months;
  }
  try {
    await crmApi(`/accounting/budgets/${budgetId}`, { method: "PATCH", body: { name: name.slice(0, 120), amounts } });
  } catch (error) { return failure(error, "That isn't possible right now."); }
  refresh();
  redirect(`/admin/accounting/budgets/${budgetId}?saved=1`);
}

export async function deleteBudget(budgetId: number, _: ExtrasState, data: FormData): Promise<ExtrasState> {
  await requirePermission("accounting.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  if (!validId(budgetId)) return { message: "That budget isn't available." };
  try {
    await crmApi(`/accounting/budgets/${budgetId}`, { method: "DELETE" });
  } catch (error) { return failure(error, "That isn't possible right now.", "The budget could not be deleted. Try again."); }
  refresh();
  redirect("/admin/accounting/budgets?saved=deleted");
}
