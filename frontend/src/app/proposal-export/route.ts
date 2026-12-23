import { csvFrom } from "@/lib/csv-proxy";
import { proposalQuery, readProposalFilters } from "@/lib/proposal-list";

/** The proposals list as a CSV file, with the filters in the address. */
export async function GET(request: Request) {
  return csvFrom(`/proposals/export?${proposalQuery(readProposalFilters(Object.fromEntries(new URL(request.url).searchParams)))}`, "proposals");
}
