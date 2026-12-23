"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ApiError, crmApi, getT, requireAdmin, requirePermission, sessionCookie } from "./api";
import type { ImportState, ImportResult } from "./lead-import-actions";
import { readMailForm } from "./mail-form";
import { startPortalVisit, endPortalVisit } from "./session";

export type CustomerActionState = { message?: string; saved?: boolean };

function failure(error: unknown): CustomerActionState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect("/admin/sign-in");
    if (error.status === 409 && error.reason) return { message: error.reason };
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again." };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 404) return { message: "This record is unavailable. Refresh and try again." };
    if (error.status === 429) return { message: "Too many tries in a row. Wait a minute and try again." };
  }
  return { message: "Unable to save your changes. Try again." };
}

const refresh = () => revalidatePath("/admin/customers", "layout");

export async function setCustomerActive(id: number, active: boolean): Promise<CustomerActionState> {
  await requirePermission("customers.manage");
  try {
    await crmApi(`/customers/${id}/active`, { method: "PUT", body: { active } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

/** Turns the chosen customers on or off, or sets their groups. */
export async function changeCustomers(ids: number[], action: "activate" | "deactivate" | "groups", _: CustomerActionState, form: FormData | null): Promise<CustomerActionState> {
  await requirePermission("customers.manage");
  try {
    await crmApi("/customers/bulk", { method: "POST", body: { ids: ids.slice(0, 500), action, ...(action === "groups" ? { group_ids: (form?.getAll("group_ids") ?? []).map(Number).filter(Boolean) } : {}) } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

export async function deleteCustomers(ids: number[], _: CustomerActionState, form: FormData): Promise<CustomerActionState> {
  await requirePermission("customers.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  let kept: number;
  try {
    ({ data: { kept } } = await crmApi<{ data: { changed: number; kept: number } }>("/customers/bulk", { method: "POST", body: { ids: ids.slice(0, 500), action: "delete", confirmation: "DELETE" } }));
  } catch (error) { return failure(error); }
  refresh();
  if (kept) return { message: (await getT())(kept === 1 ? "1 was kept, because it has projects, documents or other records. Make it inactive instead." : "{count} were kept, because they have projects, documents or other records. Make them inactive instead.", { count: kept }) };
  return { saved: true };
}

export async function deleteCustomer(id: number, _: CustomerActionState, form: FormData): Promise<CustomerActionState> {
  await requirePermission("customers.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/customers/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  refresh();
  redirect("/admin/customers?saved=deleted");
}

export async function deleteContact(customer: number, contact: number, _: CustomerActionState, form: FormData): Promise<CustomerActionState> {
  await requirePermission("customers.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/customers/${customer}/contacts/${contact}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

export async function sendPasswordLink(customer: number, contact: number): Promise<CustomerActionState> {
  await requirePermission("customers.manage");
  try {
    await crmApi(`/customers/${customer}/contacts/${contact}/invite`, { method: "POST" });
  } catch (error) { return failure(error); }
  return { saved: true, message: "The email with the password link is on its way." };
}

/** Administrators only: opens the portal as this contact sees it. The administrator's own session waits. */
export async function visitPortal(customer: number, contact: number, page = "/portal"): Promise<CustomerActionState> {
  await requireAdmin();
  try {
    const { data } = await crmApi<{ data: { token: string; expires_in: number } }>(`/customers/${customer}/contacts/${contact}/visit`, { method: "POST" });
    await startPortalVisit(data, `/admin/customers/${customer}`);
  } catch (error) { return failure(error); }
  redirect(/^\/portal(\/projects\/\d{1,15})?$/.test(page) ? page : "/portal");
}

export async function leavePortal() {
  if ((await cookies()).has(sessionCookie)) await crmApi("/auth/logout", { method: "POST" }).catch(() => undefined);
  redirect(await endPortalVisit());
}

/** Checks (dry run) or imports a CSV of customers. The API validates every row. */
export async function importCustomers(_: ImportState, data: FormData): Promise<ImportState> {
  await requirePermission("customers.manage");
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a CSV file." };
  if (file.size > 2 * 1024 * 1024) return { message: "The file can be up to 2 MB (about 2,000 customers)." };
  const body = new FormData();
  body.set("file", file);
  for (const id of data.getAll("group_ids")) body.append("group_ids[]", id);
  const dryRun = data.get("intent") !== "import";
  body.set("dry_run", dryRun ? "1" : "0");
  try {
    const { data: result } = await crmApi<{ data: ImportResult }>("/customers/import", { method: "POST", body });
    if (!dryRun) refresh();
    return { result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields)[0]?.[0] ?? "The file needs a Name or Company column and at most 2,000 rows. Save the spreadsheet as CSV and try again." };
    return { message: "The file could not be imported. Try again." };
  }
}

export async function sendStatement(customer: number, range: { from: string; to: string }, _: CustomerActionState, data: FormData): Promise<CustomerActionState> {
  await requirePermission("sales.manage");
  const { missing, body } = readMailForm(data);
  if (missing) return { message: "Choose who gets it." };
  try {
    const { data: { sent } } = await crmApi<{ data: { sent: number } }>(`/customers/${customer}/statement/send?${new URLSearchParams(range)}`, { method: "POST", body: { contact_ids: body.contact_ids, cc: body.cc ?? [], message: body.message } });
    return { saved: true, message: (await getT())(sent === 1 ? "Statement sent to 1 contact." : "Statement sent to {count} contacts.", { count: sent }) };
  } catch (error) { return failure(error); }
}
