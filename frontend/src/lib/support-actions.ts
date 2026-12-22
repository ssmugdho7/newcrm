"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can } from "./crm";
import { ApiError, crmApi, getT, requireAdmin, requirePermission, requireUser } from "./api";
import type { Area } from "./crm";
import { chosenIds } from "./chosen-ids";
import { attachmentLimits, ticketPriorities, type Ticket, type TicketActionState } from "./support";

function failure(error: unknown): TicketActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields)[0]?.[0] ?? "Check the ticket fields.", fields: error.fields };
    if (error.status === 404) return { message: "This ticket is no longer available to you." };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 429) return { message: "Too many requests. Wait a minute and try again." };
  }
  return { message: "Your change could not be saved. Try again." };
}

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
    body.set("contact_id", String(data.get("contact_id") ?? ""));
    for (const id of chosenIds(data, "assignee_ids")) body.append("assignee_ids[]", String(id));
  }
  let id: number;
  try {
    const response = await crmApi<{ data: Ticket }>("/support/tickets", { method: "POST", body });
    id = response.data.id;
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  redirect(`${area === "staff" ? "/admin/support" : "/portal/support"}/${id}`);
}

export async function sendTicketReply(area: Area, id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireUser(area);
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  const body = await messageBody(data);
  if (!(body instanceof FormData)) return body;
  try {
    await crmApi(`/support/tickets/${id}/replies`, { method: "POST", body });
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  return { saved: true };
}

export async function updateTicket(id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  const user = await requireUser("staff");
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  const body: Record<string, FormDataEntryValue | number[] | null> = { status: data.get("status") };
  if (data.has("priority")) body.priority = data.get("priority");
  if (can(user, "support.manage") && data.has("assignees_shown")) body.assignee_ids = chosenIds(data, "assignee_ids");
  if (can(user, "support.manage") && data.has("support_department_id")) body.support_department_id = data.get("support_department_id") || null;
  try {
    await crmApi(`/support/tickets/${id}`, { method: "PATCH", body });
  } catch (error) {
    return failure(error);
  }
  refresh(id);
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
  redirect("/admin/support");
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
