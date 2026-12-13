/** The file types people may upload, as an administrator set them. Laravel enforces the list. */
export type UploadTypes = { types: string[]; max_kb: number; catalogue?: { group: string; types: string[] }[] };

export const defaultUploadTypes: UploadTypes = { types: ["pdf", "jpg", "jpeg", "png", "webp", "heic", "heif", "txt", "csv", "doc", "docx", "xls", "xlsx"], max_kb: 10240 };

export function uploadAccept(types: string[], extra: string[] = []) {
  return [...new Set([...types, ...extra])].map((type) => `.${type}`).join(",");
}

/** "PDF, JPG, PNG or ZIP, up to 10 MB." */
export function uploadHint(upload: UploadTypes, extra: string[] = []) {
  const names = [...new Set([...upload.types, ...extra].filter((type) => type !== "jpeg").map((type) => type.toUpperCase()))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0] ?? "";
  return `${list}, up to ${Math.round(upload.max_kb / 1024)} MB.`;
}
