"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requireAdmin, requirePermission } from "./api";
import type { T } from "./i18n";

export type BankState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; stamp?: number };

const page = "/admin/accounting/bank";
const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const id = (raw: string) => /^\d{1,15}$/.test(raw) ? Number(raw) : null;
const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const gone = { message: "It's no longer there. Reload the page." };

function failure(error: unknown, conflict: string, fallback = "That didn't save. Try again."): BankState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 409) return { message: conflict };
    if (error.status === 403) return { message: "You can see bank feeds but not change this. Ask an administrator." };
    if (error.status === 404) return gone;
    if (error.status === 429) return { message: "That's a lot at once. Wait a minute and try again." };
  }
  return { message: fallback };
}

const refresh = () => revalidatePath("/admin/accounting", "layout");

// ----- Connecting banks ---------------------------------------------------------------------

/** Sends an administrator to Plaid's own page to sign in to the bank. */
export async function connectBank(connectionId: number | null): Promise<BankState> {
  await requireAdmin();
  if (connectionId !== null && !validId(connectionId)) return gone;
  let url: string;
  try {
    url = (await crmApi<{ data: { url: string } }>("/accounting/bank/link", { method: "POST", body: { connection_id: connectionId } })).data.url;
  } catch (error) { return failure(error, "Connect Plaid on the Add-ons page first.", "Plaid didn't answer. Try again in a minute."); }
  if (!/^https:\/\/([a-z0-9-]+\.)*plaid\.com\//i.test(url)) return { message: "Plaid didn't answer. Try again in a minute." };
  redirect(url);
}

export type FinishState = { done: boolean; message: string };

/** Picks up what happened on Plaid's page. */
export async function finishBankLink(): Promise<FinishState> {
  await requireAdmin();
  let result: { connected: number; repaired: number; waiting: number };
  try {
    result = (await crmApi<{ data: { connected: number; repaired: number; waiting: number } }>("/accounting/bank/link/finish", { method: "POST" })).data;
  } catch (error) { return { done: false, message: failure(error, "", "The CRM couldn't check with Plaid just now. Try again.").message ?? "" }; }
  refresh();
  if (result.connected) return { done: true, message: "Bank connected. Now choose where each account goes in your books." };
  if (result.repaired) return { done: true, message: "Signed in again. New transactions will arrive." };
  return { done: false, message: "No bank was connected. If you finished signing in, check again in a moment." };
}

type SyncResult = { added: number; more: boolean; ready: boolean };
const syncMessage = ({ added, more, ready }: SyncResult, t: T) => !ready ? t("The bank is still getting your transactions ready. Refresh in a few minutes.")
  : [added === 0 ? t("No new transactions.") : added === 1 ? t("1 new transaction.") : t("{count} new transactions.", { count: added }), more && t("More are coming. Refresh again.")].filter(Boolean).join(" ");

export async function syncBank(connectionId: number): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!validId(connectionId)) return gone;
  try {
    const { data } = await crmApi<{ data: SyncResult }>(`/accounting/bank/connections/${connectionId}/sync`, { method: "POST" });
    refresh();
    return { saved: true, message: syncMessage(data, await getT()), stamp: Date.now() };
  } catch (error) {
    refresh();
    return failure(error, "", "It's taking a while. Reload the page in a minute.");
  }
}

export async function disconnectBank(connectionId: number, _: BankState, data: FormData): Promise<BankState> {
  await requireAdmin();
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  if (!validId(connectionId)) return gone;
  try {
    await crmApi(`/accounting/bank/connections/${connectionId}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "", "The bank wasn't disconnected. Try again."); }
  refresh();
  redirect(`${page}?saved=disconnected`);
}

/** Chooses the account in the books for a connected bank account, then brings its transactions in. */
export async function saveFeed(feedId: number, _: BankState, data: FormData): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!validId(feedId)) return gone;
  const account = id(text(data, "ledger_account_id"));
  if (!account) return { message: "Choose the account in your books.", fields: { ledger_account_id: ["Choose the account."] } };
  const start = text(data, "start_date");
  if (!isDay(start)) return { message: "Choose the first day to bring in.", fields: { start_date: ["Choose the first day."] } };
  let connection: number;
  try {
    connection = (await crmApi<{ data: { connection_id: number } }>(`/accounting/bank/feeds/${feedId}`, { method: "PATCH", body: { ledger_account_id: account, start_date: start } })).data.connection_id;
  } catch (error) { return failure(error, "Transactions of this bank account are already in the books, so it can't move to another account. Undo them first."); }
  let saved = "feed";
  try {
    const { data: result } = await crmApi<{ data: SyncResult }>(`/accounting/bank/connections/${connection}/sync`, { method: "POST" });
    if (result.more || !result.ready) saved = "feed-soon";
  } catch { saved = "feed-soon"; }
  refresh();
  redirect(`${page}?feed=${feedId}&saved=${saved}`);
}

// ----- Statement files ----------------------------------------------------------------------

export async function importStatement(_: BankState, data: FormData): Promise<BankState> {
  await requirePermission("accounting.manage");
  const account = id(text(data, "ledger_account_id"));
  if (!account) return { message: "Choose the account.", fields: { ledger_account_id: ["Choose the account."] } };
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose the CSV file from your bank.", fields: { file: ["Choose a CSV file."] } };
  if (file.size > 2 * 1024 * 1024) return { message: "The file can be up to 2 MB.", fields: { file: ["Choose a smaller file."] } };
  const body = new FormData();
  body.set("ledger_account_id", String(account));
  body.set("money_out", text(data, "money_out") === "plus" ? "plus" : "minus");
  body.set("file", file);
  let result: { feed_id: number; added: number; already_here: number; skipped: number };
  try {
    result = (await crmApi<{ data: typeof result }>("/accounting/bank/import", { method: "POST", body })).data;
  } catch (error) { return failure(error, "This account is connected to the bank, so its transactions arrive by themselves.", "The file could not be brought in. Try again."); }
  refresh();
  redirect(`${page}?${new URLSearchParams({ feed: String(result.feed_id), saved: "file", added: String(result.added), known: String(result.already_here), skipped: String(result.skipped) })}`);
}

// ----- Sorting ------------------------------------------------------------------------------

const taken = "This transaction was just sorted, or that entry was matched to another one. Reload the page.";

/** Adds a transaction to one account, straight from the list. */
export async function addToAccount(transactionId: number, amountCents: number, _: BankState, data: FormData): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!validId(transactionId) || !Number.isSafeInteger(amountCents)) return gone;
  const account = id(text(data, "account_id"));
  if (!account) return { message: "Choose an account." };
  try {
    await crmApi(`/accounting/bank/transactions/${transactionId}/sort`, { method: "POST", body: { splits: [{ account_id: account, amount_cents: amountCents }] } });
  } catch (error) { return failure(error, taken); }
  refresh();
  return { saved: true, stamp: Date.now() };
}

type Confirm = { id: number; entry_id: number; account_id: number };

/** Confirms one or more suggested matches. */
export async function confirmMatches(items: Confirm[]): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!Array.isArray(items) || !items.length || items.length > 25 || !items.every((item) => validId(item?.id) && validId(item?.entry_id) && validId(item?.account_id))) return gone;
  let result: { confirmed: number; skipped: number };
  try {
    result = (await crmApi<{ data: typeof result }>("/accounting/bank/transactions/confirm", { method: "POST", body: { items: items.map(({ id, entry_id, account_id }) => ({ id, entry_id, account_id })) } })).data;
  } catch (error) { return failure(error, taken); }
  refresh();
  const t = await getT();
  if (result.skipped) return { message: result.skipped === 1 ? t("{confirmed} matched. 1 couldn't be matched any more: look at it again.", { confirmed: result.confirmed })
    : t("{confirmed} matched. {skipped} couldn't be matched any more: look at them again.", { confirmed: result.confirmed, skipped: result.skipped }), stamp: Date.now() };
  return { saved: true, message: t("{confirmed} matched.", { confirmed: result.confirmed }), stamp: Date.now() };
}

export async function sortTransaction(transactionId: number, feedId: number, _: BankState, data: FormData): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!validId(transactionId) || !validId(feedId)) return gone;
  const matches = data.getAll("match").map(String).flatMap((raw) => {
    const [entry, account] = raw.split(":").map(id);
    return entry && account ? [{ entry_id: entry, account_id: account }] : [];
  }).slice(0, 50);
  const amounts = data.getAll("split_cents").map(String), notes = data.getAll("split_description").map(String);
  const splits = [];
  const t = await getT();
  for (const [index, raw] of data.getAll("split_account").map(String).entries()) {
    const cents = Number(amounts[index]);
    const account = id(raw);
    if (!account && !cents) continue;
    if (!account) return { message: t("Line {line}: choose an account.", { line: index + 1 }) };
    if (!Number.isSafeInteger(cents) || cents === 0) return { message: t("Line {line}: enter an amount like 125.50.", { line: index + 1 }) };
    splits.push({ account_id: account, amount_cents: cents, description: (notes[index] ?? "").trim().slice(0, 255) || null });
  }
  if (!matches.length && !splits.length) return { message: "Tick an entry it matches, or choose an account to add it to." };
  try {
    await crmApi(`/accounting/bank/transactions/${transactionId}/sort`, { method: "POST", body: { matches, splits: splits.slice(0, 30), note: text(data, "note").slice(0, 255) || null } });
  } catch (error) { return failure(error, taken); }
  refresh();
  redirect(`${page}?feed=${feedId}&saved=sorted`);
}

export async function leaveOut(transactionId: number, feedId: number): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!validId(transactionId) || !validId(feedId)) return gone;
  try {
    await crmApi(`/accounting/bank/transactions/${transactionId}/exclude`, { method: "POST" });
  } catch (error) { return failure(error, taken); }
  refresh();
  redirect(`${page}?feed=${feedId}&saved=left-out`);
}

export async function undoSort(transactionId: number, feedId: number): Promise<BankState> {
  await requirePermission("accounting.manage");
  if (!validId(transactionId) || !validId(feedId)) return gone;
  try {
    await crmApi(`/accounting/bank/transactions/${transactionId}/undo`, { method: "POST" });
  } catch (error) { return failure(error, "This transaction cleared in a finished reconciliation, or it's already back in the list. Undo that reconciliation first."); }
  refresh();
  redirect(`${page}?feed=${feedId}&saved=undone`);
}
