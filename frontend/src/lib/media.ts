/** The staff media library (legacy Media): folders and files outside any one customer or record. */
export type MediaVisibility = "private" | "team" | "public";
export type MediaFolder = { id: number; name: string; parent_id: number | null; visibility: MediaVisibility; top_level: boolean; can_manage: boolean };
export type MediaFile = {
  id: number; name: string; mime: string; size: number; kind: "image" | "pdf" | "file"; folder_id: number | null;
  uploaded_by: string | null; created_at: string | null; updated_at: string | null; previewable: boolean;
  public_path: string | null; can_change: boolean; folder?: { id: number; name: string }[];
};
export type MediaListing = {
  data: { folder: MediaFolder | null; trail: { id: number; name: string }[]; folders: MediaFolder[]; files: MediaFile[] };
  meta?: { upload_types: string[]; folders: { id: number; path: string }[] };
};

export const mediaVisibilities: Record<MediaVisibility, { label: string; hint: string }> = {
  private: { label: "Only me", hint: "You and administrators." },
  team: { label: "All staff", hint: "Everyone on the team can open it and add files." },
  public: { label: "Public links", hint: "All staff, and each file gets a link that works without signing in." },
};

export const mediaMaxBytes = 10 * 1024 * 1024;

/** 1536 → "1.5 KB". */
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Number((bytes / 1024).toFixed(1))} KB`;
  return `${Number((bytes / 1024 / 1024).toFixed(1))} MB`;
}

/** Where staff open a file (through this site, so the session stays on the server). */
export const mediaFileHref = (id: number, inline = false) => `/media-file/${id}${inline ? "?inline=1" : ""}`;
