import { csvFrom } from "@/lib/csv-proxy";
import { projectQuery, readProjectFilters } from "@/lib/project-list";

/** The projects as a CSV file, with the filters in the address. ?ids= takes only those. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  // The API refuses sorting by price to people who may not see it.
  const query = projectQuery(readProjectFilters(params, true));
  (params.ids ?? "").split(",").filter((id) => /^\d{1,15}$/.test(id)).slice(0, 500).forEach((id) => query.append("ids[]", id));
  return csvFrom(`/projects/export?${query}`, "projects");
}
