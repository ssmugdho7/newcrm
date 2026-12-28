"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { can } from "./crm";
import { ApiError, crmApi, getT, requireAdmin, requirePermission, requireUser } from "./api";
import type { Area } from "./crm";
import { attachmentLimits, ticketPriorities, ticketStatuses, type SupportContact, type Ticket, type TicketActionState } from "./support";

function failure(error: unknown): TicketActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields)[0]?.[0] ?? "Check the ticket fields.", fields: error.fields };
    if (error.status === 409) return { message: error.reason || "Your change could not be saved. Try again." };
    if (error.status === 404) return { message: "This ticket is no longer available to you." };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 429) return { message: "Too many requests. Wait a minute and try again." };
  }
  return { message: "Your change could not be saved. Try again." };
}

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();
const id = (data: FormData, name: string) => /^\d{1,15}$/.test(text(data, name)) ? Number(text(data, name)) : null;
const list = (data: FormData, name: string, max: number) => text(data, name).split(/[,;\n]/).map((part) => part.trim()).filter(Boolean).slice(0, max);

/** Builds the multipart body for a message and its attachments, or returns an error to show. */
async function messageBody(data: FormData): Promise<FormData | TicketActionState> {
  const body = new FormData();
  body.set("message", String(data.get("message") ?? ""));
  const files = data.getAll("attachments").filter((file): file is File => file instanceof File && file.size > 0 && file.name !== "");
  if (files.length > attachmentLimits.files) return { message: (await getT())("Attach up to {count} files at a time.", { count: attachmentLimits.files }) };
  if (files.reduce((total, file) => total + file.size, 0) > attachmentLimits.bytes) return { message: "Attachments can be up to 10 MB together." };
  for (const file of files) body.append("attachments[]", file);
  return body;
}

function refresh(id: number) {
  for (const root of ["/admin/support", "/portal/support"]) {
    revalidatePath(root);
    revalidatePath(`${root}/${id}`);
  }
}

export async function createTicket(area: Area, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  if (area === "staff") await requirePermission("support.manage");
  else await requireUser("customer");
  const body = await messageBody(data);
  if (!(body instanceof FormData)) return body;
  body.set("subject", String(data.get("subject") ?? ""));
  const priority = data.get("priority");
  if (typeof priority === "string" && Object.hasOwn(ticketPriorities, priority)) body.set("priority", priority);
  const department = data.get("support_department_id");
  if (typeof department === "string" && /^\d{1,15}$/.test(department)) body.set("support_department_id", department);
  if (area === "staff") {
    if (data.has("guest_email")) {
      body.set("guest_name", text(data, "guest_name"));
      body.set("guest_email", text(data, "guest_email"));
    } else if (id(data, "contact_id")) body.set("contact_id", text(data, "contact_id"));
    else return { message: "Choose who the ticket is for.", fields: { contact_id: ["Choose who the ticket is for."] } };
    for (const name of ["support_service_id", "project_id"]) if (id(data, name)) body.set(name, text(data, name));
    list(data, "cc", 10).forEach((email) => body.append("cc[]", email));
    list(data, "tags", 20).forEach((tag) => body.append("tags[]", tag));
    for (const person of data.getAll("assignee_ids")) body.append("assignee_ids[]", person);
  }
  let ticket: number;
  try {
    const response = await crmApi<{ data: Ticket }>("/support/tickets", { method: "POST", body });
    ticket = response.data.id;
  } catch (error) {
    return failure(error);
  }
  refresh(ticket);
  redirect(`${area === "staff" ? "/admin/support" : "/portal/support"}/${ticket}`);
}

export async function sendTicketReply(area: Area, id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireUser(area);
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  const body = await messageBody(data);
  if (!(body instanceof FormData)) return body;
  const status = data.get("status");
  if (area === "staff" && typeof status === "string" && Object.hasOwn(ticketStatuses, status)) body.set("status", status);
  try {
    await crmApi(`/support/tickets/${id}/replies`, { method: "POST", body });
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  return { saved: true };
}

async function change(id: number, body: Record<string, unknown>): Promise<TicketActionState> {
  await requireUser("staff");
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  try {
    await crmApi(`/support/tickets/${id}`, { method: "PATCH", body });
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  return { saved: true };
}

export const setTicketStatus = async (id: number, status: string) => change(id, { status });
export const setTicketPriority = async (id: number, priority: string) => change(id, { priority });

/** The ticket's settings. The department and the people only change for whoever manages support. */
export async function updateTicket(ticket: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  const user = await requireUser("staff");
  if (!text(data, "subject")) return { message: "Enter a subject.", fields: { subject: ["Enter a subject."] } };
  return change(ticket, {
    subject: text(data, "subject"), support_service_id: id(data, "support_service_id"), cc: list(data, "cc", 10), ...(data.has("project_id") ? { project_id: id(data, "project_id") } : {}),
    ...(can(user, "support.manage") ? { assignee_ids: data.getAll("assignee_ids").map(Number), support_department_id: id(data, "support_department_id") } : {}),
  });
}

async function inBulk(body: Record<string, unknown>): Promise<TicketActionState> {
  try {
    const { data } = await crmApi<{ data: { changed: number; kept: number } }>("/support/tickets/bulk", { method: "POST", body });
    revalidatePath("/admin/support", "layout");
    if (!data.changed) return { message: "None of these tickets could be changed. You can change the ones assigned to you or your department." };
  } catch (error) {
    return failure(error);
  }
  return { saved: true };
}

/** The legacy "Bulk actions": what is left empty stays as it is. */
export async function changeTickets(ids: number[], _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireUser("staff");
  const people = data.getAll("assignee_ids").map(Number).filter(Boolean), tags = list(data, "tags", 20);
  const body = {
    ...(text(data, "status") ? { status: text(data, "status") } : {}), ...(text(data, "priority") ? { priority: text(data, "priority") } : {}),
    ...(id(data, "support_department_id") ? { support_department_id: id(data, "support_department_id") } : {}), ...(id(data, "support_service_id") ? { support_service_id: id(data, "support_service_id") } : {}),
    ...(tags.length ? { tags } : {}), ...(people.length ? { assignee_ids: people } : {}),
  };
  if (!Object.keys(body).length) return { message: "Choose what to change." };
  return inBulk({ ids: ids.slice(0, 500), ...body });
}

export async function deleteTickets(ids: number[], _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requirePermission("support.manage");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly as shown." };
  const result = await inBulk({ ids: ids.slice(0, 500), delete: true, confirmation: "DELETE" });
  if (result.saved) revalidatePath("/admin/trash");
  return result;
}

/** Everything in these tickets moves into one of them; the others close. */
export async function mergeTickets(ids: number[], _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireUser("staff");
  const into = id(data, "into");
  if (!into) return { message: "Choose the main ticket." };
  try {
    await crmApi("/support/tickets/merge", { method: "POST", body: { ids, into, ...(text(data, "status") ? { status: text(data, "status") } : {}) } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support", "layout");
  revalidatePath("/portal/support", "layout");
  return { saved: true };
}

/** Contacts by name, email or company, for the new-ticket form. */
export async function findContacts(query: string): Promise<SupportContact[] | null> {
  await requirePermission("support.manage");
  try {
    return (await crmApi<{ data: SupportContact[] }>(`/support/tickets/contacts?${new URLSearchParams({ q: query.trim().slice(0, 100) })}`)).data.slice(0, 12);
  } catch { return null; }
}

/** The customer's projects this person can open, to tie a ticket to. */
export async function ticketProjects(customer: number): Promise<{ id: number; name: string }[]> {
  await requireUser("staff");
  try {
    const { data } = await crmApi<{ data: { id: number; name: string }[] }>(`/projects?${new URLSearchParams({ customer: String(customer), per_page: "100" })}`);
    return data.map(({ id, name }) => ({ id, name }));
  } catch { return []; }
}

/** What tickets can be about. Administrators only; the API checks too. */
export async function saveSupportService(service: number | null, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireAdmin();
  const name = text(data, "name");
  if (!name) return { message: "Enter a name.", fields: { name: ["Enter a name."] } };
  try {
    await crmApi(service ? `/support/services/${service}` : "/support/services", { method: service ? "PATCH" : "POST", body: { name } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support", "layout");
  return { saved: true };
}

export async function removeSupportService(service: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireAdmin();
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/support/services/${service}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support", "layout");
  return { saved: true };
}

export async function trashTicket(id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requirePermission("support.manage");
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/support/tickets/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  revalidatePath("/admin/trash");
  redirect("/admin/support?saved=deleted");
}

/** Add (id null) or change a support department. Administrators only; the API checks too. */
export async function saveDepartment(id: number | null, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireAdmin();
  const name = String(data.get("name") ?? "").trim();
  if (!name) return { message: "Name the department.", fields: { name: ["Enter a name."] } };
  const email = String(data.get("email") ?? "").trim();
  const members = data.getAll("member_ids").map(String).filter((value) => /^\d{1,15}$/.test(value)).map(Number);
  try {
    await crmApi(id ? `/support/departments/${id}` : "/support/departments", {
      method: id ? "PATCH" : "POST",
      body: { name, email: email || null, hidden_from_customers: data.get("hidden_from_customers") === "on", member_ids: members, ...mailSettings(data) },
    });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support/departments");
  return { saved: true, message: id ? "Department saved." : "Department added." };
}

/** Mailbox settings for email-to-ticket. A blank password keeps the saved one. */
function mailSettings(data: FormData) {
  const text = (key: string) => String(data.get(key) ?? "").trim() || null;
  const port = Number(text("imap_port"));
  const encryption = text("imap_encryption");
  return {
    mail_enabled: data.get("mail_enabled") === "on",
    imap_host: text("imap_host"),
    imap_port: Number.isInteger(port) && port > 0 ? port : null,
    imap_encryption: encryption && ["ssl", "starttls", "none"].includes(encryption) ? encryption : null,
    imap_username: text("imap_username"),
    imap_folder: text("imap_folder"),
    imap_delete_after_import: data.get("imap_delete_after_import") === "on",
    ...(String(data.get("imap_password") ?? "") ? { imap_password: String(data.get("imap_password")) } : {}),
    imap_password_clear: data.get("imap_password_clear") === "on",
  };
}

/** Reads the department's mailbox now, to test the settings. */
export async function checkDepartmentMail(id: number): Promise<TicketActionState> {
  await requireAdmin();
  let result: { data: { mail: { error: string | null } | null }; counts: Record<string, number> };
  try {
    result = await crmApi(`/support/departments/${id}/mail-check`, { method: "POST" });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support/departments");
  const t = await getT();
  if (result.data.mail?.error) return { message: `${t("The mailbox couldn't be read.")} ${t(result.data.mail.error)}` };
  const labels: Record<string, string> = { ticket: t("new tickets"), reply: t("replies"), ignored: t("ignored"), unknown_sender: t("from unknown senders"), not_allowed: t("from contacts without support access"), duplicate: t("already imported") };
  const parts = Object.entries(result.counts).map(([key, count]) => `${count} ${labels[key] ?? key}`);
  return { saved: true, message: parts.length ? t("Mailbox read: {parts}.", { parts: parts.join(", ") }) : "Mailbox read. No new email." };
}

export async function deleteDepartment(id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireAdmin();
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/support/departments/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support/departments");
  revalidatePath("/admin/support");
  return { saved: true };
}
