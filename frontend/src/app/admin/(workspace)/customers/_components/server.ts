import "server-only";
import { notFound } from "@/platform/navigation";
import { ApiError, crmApi } from "@/lib/api";
import type { Account, Contact, Conversion } from "./types";

export function validId(value: string): number {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(id) || id < 1) notFound();
  return id;
}

export function pageNumber(value: string | string[] | undefined): number {
  return typeof value === "string" && /^\d{1,6}$/.test(value) ? Math.max(1, Number(value)) : 1;
}

async function fetchRecord<T>(path: string) {
  try {
    return (await crmApi<{ data: T }>(path)).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
export const fetchGroups = async () => (await crmApi<{ data: { id: number; name: string }[] }>("/customer-groups")).data.map(({ id, name }) => ({ id, name }));
export const fetchAccount = (customer: number) => fetchRecord<Account>(`/customers/${customer}`);
export const fetchContact = (customer: number, contact: number) => fetchRecord<Contact>(`/customers/${customer}/contacts/${contact}`);
export const fetchConversion = (lead: number) => fetchRecord<Conversion>(`/leads/${lead}/conversion`);
