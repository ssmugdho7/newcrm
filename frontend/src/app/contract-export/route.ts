import { contractQuery, readFilters } from "@/lib/contract-list";
import { csvFrom } from "@/lib/csv-proxy";

/** The contracts list as a CSV file, with the filters in the address. */
export async function GET(request: Request) {
  return csvFrom(`/contracts/export?${contractQuery(readFilters(Object.fromEntries(new URL(request.url).searchParams)))}`, "contracts");
}
