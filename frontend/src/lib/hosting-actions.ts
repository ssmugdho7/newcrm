"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi } from "@/lib/api";
import type { HostingActionState } from "@/lib/hosting-types";

const hostingPath = "/admin/hosting";

function input(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

async function request(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  operation: string,
  body: Record<string, string | number>,
): Promise<HostingActionState> {
  try {
    await crmApi(`/hosting/${operation}`, { method, body });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect("/admin/sign-in");
      if (error.status === 403) return { message: "Hosting changes require administrator access." };
      if (error.status === 422) {
        const issue = Object.values(error.fields).flat()[0];
        return { message: issue ?? "Check the fields and try again." };
      }
      if (error.status === 409) return { message: "Connect this cPanel account before making changes." };
      if (error.status === 429) return { message: "Too many requests. Wait a minute and try again." };
      if (error.status === 502 || error.status === 503) {
        return { message: "Could not confirm the change with cPanel. Reload and check the result before trying again." };
      }
    }
    return { message: "Hosting management is unavailable right now." };
  }

  revalidatePath(hostingPath);
  return { saved: true };
}

export async function connectHosting(_: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("PUT", "connection", { username: input(data, "username").trim(), token: input(data, "token").trim() });
}

export async function disconnectHosting(_: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("DELETE", "connection", { confirmation: input(data, "confirmation") });
}

export async function createMailbox(_: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("POST", "mailboxes", {
    address: `${input(data, "mailbox").trim()}@${input(data, "domain")}`,
    password: input(data, "password"),
    quota_mb: input(data, "quota_mb"),
  });
}

export async function changeMailboxPassword(address: string, _: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("PATCH", "mailboxes/password", { address, password: input(data, "password") });
}

export async function updateMailboxQuota(address: string, _: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("PATCH", "mailboxes/quota", { address, quota_mb: input(data, "quota_mb") });
}

export async function deleteMailbox(address: string, _: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("DELETE", "mailboxes", { address, confirmation: input(data, "confirmation") });
}

export async function createForwarder(_: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("POST", "forwarders", {
    address: `${input(data, "mailbox").trim()}@${input(data, "domain")}`,
    destination: input(data, "destination").trim(),
  });
}

export async function deleteForwarder(address: string, destination: string, _: HostingActionState, data: FormData): Promise<HostingActionState> {
  return request("DELETE", "forwarders", { address, destination, confirmation: input(data, "confirmation") });
}
