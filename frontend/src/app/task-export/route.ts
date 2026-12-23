import { csvFrom } from "@/lib/csv-proxy";
import { readTaskFilters, taskQuery } from "@/lib/task-list";

/** The tasks as a CSV file, with the filters in the address. ?ids= takes only those. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const ids = (params.ids ?? "").split(",").filter((id) => /^\d{1,15}$/.test(id)).slice(0, 500);
  const query = taskQuery(readTaskFilters(params), ids.length > 0);
  ids.forEach((id) => query.append("ids[]", id));
  return csvFrom(`/tasks/export?${query}`, "tasks");
}
