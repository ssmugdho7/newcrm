"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import type { Party } from "./agreement-actions";
import { ApiError, crmApi, requireAdmin, requireUser } from "./api";
import type { ImportResult, ImportState } from "./lead-import-actions";
import type { NoteRow } from "./notes";

export type NoteState = { message?: string; saved?: boolean; link?: string | null; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => { const value = data.get(name); return typeof value === "string" ? value.trim() : ""; };
const number = (data: FormData, name: string) => /^\d{1,15}$/.test(text(data, name)) ? Number(text(data, name)) : null;

function failure(error: unknown, fallback: string): NoteState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You can't change this one." };
  if (error instanceof ApiError && error.status === 404) return { message: "This note is no longer available to you." };
  return { message: fallback };
}

/** A note also shows on the page of what it is about. */
function refresh() {
  revalidatePath("/admin", "layout");
}

export async function saveNotePage(noteId: number | null, _: NoteState, data: FormData): Promise<NoteState> {
  await requireUser("staff");
  const body = {
    title: text(data, "title"), body: text(data, "body"), source: text(data, "source"), record_id: number(data, "record_id"), type: text(data, "type"), priority: text(data, "priority"),
    color: text(data, "color"), private: data.get("private") === "on", assigned_to: number(data, "assigned_to"),
  };
  let saved: number;
  try {
    ({ data: { id: saved } } = await crmApi<{ data: { id: number } }>(noteId ? `/notes/${noteId}` : "/notes", { method: noteId ? "PATCH" : "POST", body }));
  } catch (error) { return failure(error, "The note could not be saved. Try again."); }
  // The note is there, so a file that doesn't go through is only missing: the page says so and takes it again.
  let missing = false;
  for (const file of data.getAll("files")) {
    if (!(file instanceof File) || !file.name || file.size === 0) continue;
    const upload = new FormData();
    upload.set("file", file);
    try { await crmApi(`/records/note/${saved}/files`, { method: "POST", body: upload }); } catch { missing = true; }
  }
  refresh();
  redirect(`/admin/notes/${saved}?saved=${missing ? "no_file" : noteId ? "updated" : "added"}`);
}

export async function deleteNotes(ids: number[], _: NoteState, data: FormData): Promise<NoteState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    const { data: result } = await crmApi<{ data: { changed: number; kept: number } }>("/notes/bulk", { method: "POST", body: { ids: ids.slice(0, 500), confirmation: "DELETE" } });
    refresh();
    if (!result.changed) return { message: "You can't delete notes somebody else wrote." };
    return { saved: true };
  } catch (error) { return failure(error, "The notes could not be deleted. Try again."); }
}

export async function deleteNotePage(id: number, state: NoteState, data: FormData): Promise<NoteState> {
  const result = await deleteNotes([id], state, data);
  if (result.saved) redirect("/admin/notes?saved=deleted");
  return result;
}

/** Makes the private link of a note, or stops it. */
export async function shareNote(id: number, on: boolean): Promise<NoteState> {
  await requireUser("staff");
  if (!Number.isSafeInteger(id)) return { message: "This note is no longer available to you." };
  try {
    const { data } = await crmApi<{ data: NoteRow }>(`/notes/${id}/share`, { method: on ? "POST" : "DELETE" });
    revalidatePath("/admin/notes", "layout");
    return { saved: true, link: data.link };
  } catch (error) { return failure(error, "The link could not be changed. Try again."); }
}

/** The records a note can be about, for the search box of the form. */
export async function findNoteRecords(source: string, query: string): Promise<Party[] | null> {
  await requireUser("staff");
  if (!/^[a-z0-9_]{1,60}$/.test(source)) return null;
  try {
    const { data } = await crmApi<{ data: { id: number; name: string }[] }>(`/notes/records/${source}?${new URLSearchParams({ q: query.trim().slice(0, 100) })}`);
    return data.map(({ id, name }) => ({ type: "customer", id, name }));
  } catch { return null; }
}

export async function importNotes(_: ImportState, data: FormData): Promise<ImportState> {
  await requireUser("staff");
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a CSV file." };
  if (file.size > 2 * 1024 * 1024) return { message: "The file can be up to 2 MB (about 1,000 notes)." };
  const body = new FormData(), check = data.get("intent") !== "import";
  body.set("file", file);
  body.set("dry_run", check ? "1" : "0");
  try {
    const { data: result } = await crmApi<{ data: ImportResult }>("/notes/import", { method: "POST", body });
    if (!check) refresh();
    return { result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields)[0]?.[0] || error.reason || "The file needs a description column and at most 1,000 rows. Save the spreadsheet as CSV and try again." };
    return { message: "The file could not be imported. Try again." };
  }
}

export async function saveNoteColor(_: NoteState, data: FormData): Promise<NoteState> {
  await requireAdmin();
  try { await crmApi("/notes/color", { method: "PUT", body: { color: text(data, "color") } }); } catch (error) { return failure(error, "The color could not be saved. Try again."); }
  revalidatePath("/admin/notes", "layout");
  return { saved: true };
}

export async function saveNoteLabel(kind: "source" | "type", id: number | null, _: NoteState, data: FormData): Promise<NoteState> {
  await requireAdmin();
  const body = { name: text(data, "name"), color: text(data, "color"), ...(data.has("key") ? { key: text(data, "key") } : {}), ...(id ? { active: data.get("active") === "on" } : {}) };
  try { await crmApi(`/notes/labels/${kind}${id ? `/${id}` : ""}`, { method: id ? "PATCH" : "POST", body }); } catch (error) { return failure(error, "That didn't save. Try again."); }
  refresh();
  return { saved: true };
}

export async function removeNoteLabel(kind: "source" | "type", id: number, _: NoteState, data: FormData): Promise<NoteState> {
  await requireAdmin();
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try { await crmApi(`/notes/labels/${kind}/${id}`, { method: "DELETE" }); } catch (error) { return failure(error, "That could not be removed. Try again."); }
  refresh();
  return { saved: true };
}
