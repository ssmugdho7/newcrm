import { csvFrom } from "@/lib/csv-proxy";
import { proxyFile } from "@/lib/file-proxy";
import { noteQuery, readNoteFilters } from "@/lib/notes";

/** The notes as a CSV, Excel or PDF file, with the filters in the address. ?ids= takes only those. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const format = ["xlsx", "pdf"].includes(params.format) ? params.format : "csv";
  const query = noteQuery(readNoteFilters(params));
  query.set("format", format);
  (params.ids ?? "").split(",").filter((id) => /^\d{1,15}$/.test(id)).slice(0, 500).forEach((id) => query.append("ids[]", id));
  return format === "csv" ? csvFrom(`/notes/export?${query}`, "notes") : proxyFile(`/notes/export?${query}`, true);
}
