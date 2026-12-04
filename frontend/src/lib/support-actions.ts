"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can } from "./crm";
import { ApiError, crmApi, requirePermission, requireUser } from "./api";
import type { Area } from "./crm";
import type { Ticket, TicketActionState } from "./support";

function failure(error: unknown): TicketActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields)[0]?.[0] ?? "Check the ticket fields.", fields: error.fields };
    if (error.status === 404) return { message: "This ticket is no longer available to you." };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 429) return { message: "Too many requests. Wait a minute and try again." };
  }
  return { message: "Your change could not be saved. Try again." };
}

function refresh(id: number) {
  for (const root of ["/admin/support", "/portal/support"]) {
    revalidatePath(root);
    revalidatePath(`${root}/${id}`);
  }
}

export async function createTicket(_: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireUser("customer");
  let id: number;
  try {
    const response = await crmApi<{ data: Ticket }>("/support/tickets", {
      method: "POST",
      body: { subject: data.get("subject"), message: data.get("message") },
    });
    id = response.data.id;
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  redirect(`/portal/support/${id}`);
}

export async function sendTicketReply(area: Area, id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  await requireUser(area);
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  try {
    await crmApi(`/support/tickets/${id}/replies`, {
      method: "POST",
      body: { message: data.get("message") },
    });
  } catch (error) {
    return failure(error);
  }
  refresh(id);
  return { saved: true };
}

export async function updateTicket(id: number, _: TicketActionState, data: FormData): Promise<TicketActionState> {
  const user = await requireUser("staff");
  if (!Number.isSafeInteger(id) || id <= 0) return { message: "Invalid ticket." };
  const body: Record<string, FormDataEntryValue | null> = { status: data.get("status") };
  if (can(user, "support.manage") && data.has("assigned_to")) body.assigned_to = data.get("assigned_to") || null;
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
