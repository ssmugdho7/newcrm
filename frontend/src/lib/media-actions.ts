"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, getT, requireUser } from "./api";
import { mediaMaxBytes, type MediaVisibility } from "./media";

export type MediaState = { saved?: boolean; message?: string; stamp?: number };

const visibilities: MediaVisibility[] = ["private", "team", "public"];
const validId = (id: unknown): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0;

function failure(error: unknown, fallback = "That didn't save. Try again."): MediaState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again." };
    // The API answers 409 only when a folder still has folders or files in it.
    if (error.status === 409) return { message: "Empty the folder first: move or delete what is in it." };
    if (error.status === 403) return { message: "Only the person who added it, the folder's owner or an administrator can do that." };
    if (error.status === 404) return { message: "It's no longer there. Reload the page." };
    if (error.status === 413) return { message: "Choose a file up to 10 MB." };
    if (error.status === 429) return { message: "That's a lot at once. Wait a moment and try again." };
  }
  return { message: fallback };
}

const done = (message?: string): MediaState => {
  revalidatePath("/admin/media");
  return { saved: true, message, stamp: Date.now() };
};

export async function createMediaFolder(parent: number | null, _: MediaState, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { message: "Name the folder." };
  const visibility = String(form.get("visibility") ?? "");
  if (parent === null && !visibilities.includes(visibility as MediaVisibility)) return { message: "Choose who can see the folder." };
  if (parent !== null && !validId(parent)) return { message: "That folder isn't available." };
  try {
    await crmApi("/media/folders", { method: "POST", body: { name, parent_id: parent, visibility: parent === null ? visibility : null } });
  } catch (error) { return failure(error); }
  return done("Folder added.");
}

export async function updateMediaFolder(id: number, _: MediaState, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  if (!validId(id)) return { message: "That folder isn't available." };
  const body: Record<string, string> = {};
  if (form.has("name")) {
    const name = String(form.get("name") ?? "").trim();
    if (!name) return { message: "Name the folder." };
    body.name = name;
  }
  if (form.has("visibility")) {
    const visibility = String(form.get("visibility"));
    if (!visibilities.includes(visibility as MediaVisibility)) return { message: "Choose who can see the folder." };
    body.visibility = visibility;
  }
  try {
    await crmApi(`/media/folders/${id}`, { method: "PATCH", body });
  } catch (error) { return failure(error); }
  return done("Folder saved.");
}

export async function deleteMediaFolder(id: number, _: MediaState, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  if (!validId(id)) return { message: "That folder isn't available." };
  try {
    await crmApi(`/media/folders/${id}`, { method: "DELETE", body: { confirmation: String(form.get("confirmation") ?? "") } });
  } catch (error) { return failure(error, "The folder could not be deleted. Try again."); }
  return done();
}

/** One file per call, so each stays under the upload limit; the page sends several one after another. */
export async function uploadMediaFile(folder: number | null, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  const file = form.get("file");
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a file to upload." };
  if (file.size > mediaMaxBytes) return { message: (await getT())("{name} is over 10 MB.", { name: file.name }) };
  if (folder !== null && !validId(folder)) return { message: "That folder isn't available." };
  const body = new FormData();
  body.set("file", file);
  if (folder !== null) body.set("folder_id", String(folder));
  try {
    await crmApi("/media/files", { method: "POST", body });
  } catch (error) {
    const result = failure(error, "The file could not be uploaded. Try again.");
    return { message: `${file.name}: ${(await getT())(result.message ?? "")}` };
  }
  return { saved: true };
}

export async function refreshMedia(): Promise<void> {
  await requireUser("staff");
  revalidatePath("/admin/media");
}

export async function renameMediaFile(id: number, _: MediaState, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  const name = String(form.get("name") ?? "").trim();
  if (!validId(id)) return { message: "That file isn't available." };
  if (!name) return { message: "Name the file." };
  try {
    await crmApi(`/media/files/${id}`, { method: "PATCH", body: { name } });
  } catch (error) { return failure(error); }
  return done("File renamed.");
}

/** folder "" means My files. */
export async function moveMediaFile(id: number, _: MediaState, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  const raw = String(form.get("folder_id") ?? "");
  const folder = raw === "" ? null : Number(raw);
  if (!validId(id) || (folder !== null && !validId(folder))) return { message: "Choose a folder." };
  try {
    await crmApi(`/media/files/${id}`, { method: "PATCH", body: { folder_id: folder } });
  } catch (error) { return failure(error); }
  return done("File moved.");
}

export async function deleteMediaFile(id: number, _: MediaState, form: FormData): Promise<MediaState> {
  await requireUser("staff");
  if (!validId(id)) return { message: "That file isn't available." };
  try {
    await crmApi(`/media/files/${id}`, { method: "DELETE", body: { confirmation: String(form.get("confirmation") ?? "") } });
  } catch (error) { return failure(error, "The file could not be deleted. Try again."); }
  return done();
}
