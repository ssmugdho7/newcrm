"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireAdmin, requirePermission } from "./api";
import { listValue, managedLists, type ListEntry, type ListName } from "./managed-lists";

type Row = { id: number; key?: string; name: string };
export type ListState = { entries?: ListEntry[]; entry?: ListEntry; message?: string };
/** What a new name can come with. The lists that have no use for it leave it out. */
export type ListExtras = { color?: string; phase?: string };

/** Where the API keeps each list. */
const paths: Record<ListName, string> = {
  "lead-statuses": "/lead-statuses", "lead-sources": "/lead-sources", "customer-groups": "/customer-groups", "expense-categories": "/expense-categories", "contract-types": "/contract-types",
  "project-statuses": "/project-statuses", "price-groups": "/sales/items/groups", "article-groups": "/knowledge-base/groups", departments: "/support/departments", services: "/support/services",
};

const entry = (row: Row): ListEntry => ({ id: row.id, value: listValue(row), name: row.name });

async function rows(list: ListName): Promise<Row[]> {
  if (list === "lead-statuses" || list === "lead-sources") {
    const { data } = await crmApi<{ data: { statuses: Row[]; sources: Row[] } }>("/lead-catalog");
    return list === "lead-statuses" ? data.statuses : data.sources;
  }
  if (list === "price-groups") return (await crmApi<{ groups: Row[] }>("/sales/items")).groups;
  if (list === "article-groups") return (await crmApi<{ groups: Row[] }>("/knowledge-base")).groups;
  return (await crmApi<{ data: Row[] }>(paths[list])).data;
}

const known = (list: ListName) => Object.hasOwn(managedLists, list);
const allowed = (list: ListName) => { const { may } = managedLists[list]; return may === "admin" ? requireAdmin() : requirePermission(may); };

/** The names in a list as they are now. */
export async function readList(list: ListName): Promise<ListState> {
  if (!known(list)) return { message: "Choose a list to change." };
  await allowed(list);
  try {
    return { entries: (await rows(list)).map(entry) };
  } catch {
    return { message: "The names could not be loaded. Close this and try again." };
  }
}

/** Adds a name (id null) or changes one. Every open page shows it from then on. */
export async function saveInList(list: ListName, id: number | null, name: string, extras: ListExtras = {}): Promise<ListState> {
  if (!known(list) || (id !== null && (!Number.isSafeInteger(id) || id < 1))) return { message: "Choose a list to change." };
  await allowed(list);
  const text = typeof name === "string" ? name.trim() : "";
  if (!text) return { message: "Enter a name." };
  const { coloured, phased } = managedLists[list];
  const body = id !== null ? { name: text } : {
    name: text, ...(coloured ? { color: extras.color } : {}), ...(phased ? { phase: extras.phase } : {}), ...(list === "lead-statuses" ? { outcome: "open" } : {}),
  };
  try {
    const { data } = await crmApi<{ data: Row }>(id === null ? paths[list] : `${paths[list]}/${id}`, { method: id === null ? "POST" : list === "customer-groups" ? "PUT" : "PATCH", body });
    revalidatePath("/admin", "layout");
    return { entry: entry(data) };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the name and try again." };
      if (error.status === 409 && error.reason) return { message: error.reason };
      if (error.status === 403) return { message: "You do not have permission to make this change." };
      if (error.status === 404) return { message: "Somebody removed this name. Close this and try again." };
    }
    return { message: "Unable to save your changes. Try again." };
  }
}
