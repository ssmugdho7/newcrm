/** "840 B", "12 KB" or "1.5 MB". */
export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const megabytes = (count: number) => Math.round(count * 1024 * 1024);

/** Whether a file fits an input's `accept` list (".pdf,image/*"). Dropped files skip the browser's own check. */
export function fitsAccept(file: { name: string; type: string }, accept?: string) {
  const allowed = (accept ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  if (!allowed.length) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  // Some phones don't say what a file is. Without extensions to go by, leave it to the server.
  if (!type && !allowed.some((entry) => entry.startsWith("."))) return true;
  return allowed.some((entry) => entry.startsWith(".") ? name.endsWith(entry)
    : entry.endsWith("/*") ? type.startsWith(entry.slice(0, -1)) : type === entry);
}
