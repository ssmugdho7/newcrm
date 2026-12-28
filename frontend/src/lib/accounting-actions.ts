"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission } from "./api";
import { parseCents } from "./sales";

export type AccountingState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; stamp?: number };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const id = (raw: string) => /^\d{1,15}$/.test(raw) ? Number(raw) : null;
const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The API's own 422 wording is shown; other failures get a fixed message for their status. */
function failure(error: unknown, conflict: string, fallback = "That didn't save. Try again."): AccountingState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: conflict };
    if (error.status === 403) return { message: "You can see the books but not change them. Ask an administrator for the accounting grant." };
    if (error.status === 404) return { message: "It's no longer there. Reload the page." };
    if (error.status === 429) return { message: "That's a lot at once. Wait a minute and try again." };
  }
  return { message: fallback };
}

function refresh() {
  revalidatePath("/admin/accounting", "layout");
}

export async function saveAccount(accountId: number | null, _: AccountingState, data: FormData): Promise<AccountingState> {
  await requirePermission("accounting.manage");
  if (accountId !== null && !validId(accountId)) return { message: "That account isn't available." };
  const name = text(data, "name");
  if (!name) return { message: "Name the account.", fields: { name: ["Name the account."] } };
  const body: Record<string, unknown> = {
    name, number: text(data, "number") || null, type: text(data, "type"), detail_type: text(data, "detail_type") || null,
    parent_id: id(text(data, "parent_id")), description: text(data, "description") || null, active: data.get("active") === "on",
  };
  if (accountId === null) delete body.active;
  try {
    await crmApi(accountId ? `/accounting/accounts/${accountId}` : "/accounting/accounts", { method: accountId ? "PATCH" : "POST", body });
  } catch (error) { return failure(error, "That change isn't possible for this account."); }
  refresh();
  redirect(`/admin/accounting?saved=${accountId ? "account-updated" : "account-added"}`);
}

export async function deleteAccount(accountId: number, _: AccountingState, data: FormData): Promise<AccountingState> {
  await requirePermission("accounting.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  if (!validId(accountId)) return { message: "That account isn't available." };
  try {
    await crmApi(`/accounting/accounts/${accountId}`, { method: "DELETE" });
  } catch (error) { return failure(error, "This account has entries or sub-accounts, or invoices, payments or expenses post to it. Make it inactive instead.", "The account could not be deleted. Try again."); }
  refresh();
  redirect("/admin/accounting?saved=account-deleted");
}

export async function saveEntry(entryId: number | null, kind: "journal" | "transfer", _: AccountingState, data: FormData): Promise<AccountingState> {
  await requirePermission("accounting.manage");
  if (entryId !== null && !validId(entryId)) return { message: "That entry isn't available." };
  const entryDate = text(data, "entry_date");
  if (!isDay(entryDate)) return { message: "Choose the date.", fields: { entry_date: ["Choose the date."] } };
  const body: Record<string, unknown> = { kind, entry_date: entryDate, number: text(data, "number") || null, memo: text(data, "memo") || null };
  if (kind === "transfer") {
    const amount = parseCents(text(data, "amount"));
    if (!amount) return { message: "Enter the amount to move, like 250.00.", fields: { amount_cents: ["Enter an amount, like 250.00."] } };
    Object.assign(body, { from_account_id: id(text(data, "from_account_id")), to_account_id: id(text(data, "to_account_id")), amount_cents: amount });
  } else {
    const accounts = data.getAll("line_account").map(String), debits = data.getAll("line_debit").map(String), credits = data.getAll("line_credit").map(String), notes = data.getAll("line_description").map(String);
    const lines = [];
    for (let index = 0; index < Math.min(accounts.length, 50); index++) {
      const debitRaw = (debits[index] ?? "").trim(), creditRaw = (credits[index] ?? "").trim();
      if (!accounts[index] && !debitRaw && !creditRaw) continue;
      const debit = debitRaw ? parseCents(debitRaw) : 0, credit = creditRaw ? parseCents(creditRaw) : 0;
      if (debit === null || credit === null) return { message: (await getT())("Line {number}: enter amounts like 125.50.", { number: index + 1 }) };
      lines.push({ account_id: id(accounts[index]), debit_cents: debit, credit_cents: credit, description: (notes[index] ?? "").trim().slice(0, 255) || null });
    }
    if (lines.length < 2) return { message: "A journal entry needs at least two lines." };
    body.lines = lines;
  }
  let saved: { data: { id: number } };
  try {
    saved = await crmApi<{ data: { id: number } }>(entryId ? `/accounting/entries/${entryId}` : "/accounting/entries", { method: entryId ? "PUT" : "POST", body });
  } catch (error) { return failure(error, "This entry comes from an invoice, payment or expense. Change that record instead."); }
  refresh();
  redirect(`/admin/accounting/journal/${saved.data.id}?saved=${entryId ? "updated" : "added"}`);
}

export async function deleteEntry(entryId: number, _: AccountingState, data: FormData): Promise<AccountingState> {
  await requirePermission("accounting.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  if (!validId(entryId)) return { message: "That entry isn't available." };
  try {
    await crmApi(`/accounting/entries/${entryId}`, { method: "DELETE" });
  } catch (error) { return failure(error, "This entry comes from an invoice, payment or expense. Change that record instead.", "The entry could not be deleted. Try again."); }
  refresh();
  redirect("/admin/accounting/journal?saved=deleted");
}

const autoKinds = ["invoice", "credit_note", "payment", "expense"];
const roles = ["receivable", "sales", "discounts", "sales_tax", "deposit", "expense", "paid_from"];

export async function saveLedgerSettings(_: AccountingState, data: FormData): Promise<AccountingState> {
  await requirePermission("accounting.manage");
  const month = Number(text(data, "year_start_month"));
  const pick = (prefix: string, keys: string[]) => Object.fromEntries(keys.map((key) => [key, id(text(data, `${prefix}[${key}]`))]));
  const methods = data.getAll("method_keys").map(String).filter((key) => /^[a-z_]{1,30}$/.test(key));
  const categories = data.getAll("category_keys").map(String).filter((key) => /^[a-z_]{1,30}$/.test(key));
  const body = {
    basis: text(data, "basis") === "cash" ? "cash" : "accrual",
    year_start_month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : 1,
    auto: Object.fromEntries(autoKinds.map((kind) => [kind, data.get(`auto[${kind}]`) === "on"])),
    accounts: pick("accounts", roles),
    payment_methods: pick("payment_methods", methods),
    expense_categories: pick("expense_categories", categories),
  };
  try {
    await crmApi("/accounting/settings", { method: "PUT", body });
  } catch (error) { return failure(error, "That change isn't possible."); }
  refresh();
  return { saved: true, message: "Settings saved. Use “Post everything again” to apply them to past records.", stamp: Date.now() };
}

export async function rebuildLedger(_: AccountingState, data: FormData): Promise<AccountingState> {
  await requirePermission("accounting.manage");
  if (data.get("confirm") !== "yes") return { message: "Tick the box to confirm." };
  let result: { data: { posted: Record<string, number> } };
  try {
    result = await crmApi<{ data: { posted: Record<string, number> } }>("/accounting/rebuild", { method: "POST" });
  } catch (error) { return failure(error, "That isn't possible right now.", "Posting didn't finish. Nothing changed; try again."); }
  refresh();
  const p = result.data.posted;
  return { saved: true, stamp: Date.now(), message: (await getT())("Posted {invoices} invoices, {credits} credit notes, {payments} payments and {expenses} expenses.", { invoices: p.invoice ?? 0, credits: p.credit_note ?? 0, payments: p.payment ?? 0, expenses: p.expense ?? 0 }) };
}
