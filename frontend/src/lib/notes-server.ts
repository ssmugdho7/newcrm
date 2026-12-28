import "server-only";
import { notFound } from "@/platform/navigation";
import { ApiError, crmApi } from "./api";
import type { NoteRow, NoteSetup } from "./notes";

export async function readNote(id: string): Promise<NoteRow> {
  if (!/^\d{1,15}$/.test(id)) notFound();
  try { return (await crmApi<{ data: NoteRow }>(`/notes/${id}`)).data; } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}

export const readNoteSetup = () => crmApi<{ data: NoteSetup }>("/notes/setup").then(({ data }) => data);
