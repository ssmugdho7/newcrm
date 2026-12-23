import { csvFrom } from "@/lib/csv-proxy";
import { readTicketFilters, ticketQuery } from "@/lib/ticket-list";

/** The support tickets as a CSV file, with the filters in the address. ?ids= takes only those. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = ticketQuery(readTicketFilters(params));
  (params.ids ?? "").split(",").filter((id) => /^\d{1,15}$/.test(id)).slice(0, 500).forEach((id) => query.append("ids[]", id));
  return csvFrom(`/support/tickets/export?${query}`, "tickets");
}
