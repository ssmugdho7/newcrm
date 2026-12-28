"use server";

import { revalidatePath } from "@/platform/cache";
import { notFound, redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import type { Account } from "./types";

type FieldErrors = Record<string, string[]>;
export type CustomerFormState = { message?: string; fields?: FieldErrors };

function value(form: FormData, name: string) {
  const raw = form.get(name);
  return typeof raw === "string" ? raw : "";
}

function optional(form: FormData, name: string) {
  return value(form, name).trim() || null;
}

/** People type "example.com"; the API wants the whole address. */
function webAddress(raw: string) {
  const text = raw.trim();
  return text ? /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}` : null;
}

function accountBody(form: FormData) {
  return {
    name: value(form, "name").trim(),
    phone: optional(form, "phone"),
    billing_address: optional(form, "billing_address"),
    service_address: optional(form, "service_address"),
    ...(form.has("website") ? { website: webAddress(value(form, "website")) } : {}),
    ...(form.has("kind") ? { kind: optional(form, "kind") } : {}),
    ...(form.has("has_groups") ? { group_ids: form.getAll("group_ids").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0) } : {}),
  };
}

function contactBody(form: FormData, prefix = "") {
  const invite = form.get(prefix + "send_invite") === "on";
  return {
    ...(form.has(prefix + "has_primary") ? { primary: form.get(prefix + "primary") === "on" } : {}),
    ...(invite ? { send_invite: true } : {}),
    name: value(form, prefix + "name").trim(),
    email: value(form, prefix + "email").trim(),
    phone: optional(form, prefix + "phone"),
    title: optional(form, prefix + "title"),
    password: invite ? null : value(form, prefix + "password") || null,
    portal_enabled: form.get(prefix + "portal_enabled") === "on",
    portal_permissions: form.getAll(prefix + "portal_permissions").filter((item): item is string => typeof item === "string"),
    locale: value(form, prefix + "locale") === "es" ? "es" : "en",
  };
}

function knownId(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  return id;
}

function errorState(error: unknown): CustomerFormState {
  if (error instanceof ApiError && error.status === 422) return { message: "Review the marked fields.", fields: error.fields };
  if (error instanceof ApiError && error.status === 401) redirect("/admin/sign-in");
  if (error instanceof ApiError && error.status === 404) return { message: "This record is unavailable. It may have changed while you were editing." };
  return { message: "We couldn’t save this change. Try again." };
}

export async function saveAccount(id: number | null, _: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  await requirePermission("customers.manage");
  const path = id === null ? "/customers" : `/customers/${knownId(id)}`;
  let account: Account;
  try {
    const result = await crmApi<{ data: Account }>(path, {
      method: id === null ? "POST" : "PATCH", body: accountBody(form),
    });
    account = result.data;
  } catch (error) {
    return errorState(error);
  }
  revalidatePath("/admin/customers");
  redirect(`/admin/customers/${account.id}?saved=account`);
}

export async function saveContact(accountId: number, contactId: number | null, _: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  await requirePermission("customers.manage");
  const base = `/customers/${knownId(accountId)}/contacts`;
  try {
    await crmApi(contactId === null ? base : `${base}/${knownId(contactId)}`, {
      method: contactId === null ? "POST" : "PATCH", body: contactBody(form),
    });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath("/admin/customers");
  redirect(`/admin/customers/${accountId}?tab=contacts&saved=contact`);
}

export async function convertLead(id: number, _: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  await requirePermission("customers.manage");
  let account: Account;
  try {
    const result = await crmApi<{ data: Account }>(`/leads/${knownId(id)}/conversion`, {
      method: "POST",
      body: {
        ...accountBody(form),
        contact: form.has("create_contact") ? contactBody(form, "contact.") : null,
        copy_notes: form.get("copy_notes") === "on",
        fields: Object.fromEntries([...form.entries()].flatMap(([name, to]) => /^copy_\d+$/.test(name) && Number(to) ? [[name.slice(5), Number(to)]] : [])),
      },
    });
    account = result.data;
  } catch (error) {
    return errorState(error);
  }
  revalidatePath("/admin/customers");
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
  redirect(`/admin/customers/${account.id}?saved=conversion`);
}
