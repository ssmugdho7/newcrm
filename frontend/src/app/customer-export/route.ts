import { contactQuery, customerQuery, readContactFilters, readCustomerFilters } from "@/lib/customer-list";
import { csvFrom } from "@/lib/csv-proxy";

/** The customers (or with ?list=contacts, every contact) as a CSV file, with the filters in the address. ?ids= takes only those. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const params = Object.fromEntries(search);
  if (params.list === "contacts") return csvFrom(`/contacts/export?${contactQuery(readContactFilters(params))}`, "contacts");
  // The API refuses money filters to people who may not see sales.
  const query = customerQuery(readCustomerFilters(params, 0, true));
  (params.ids ?? "").split(",").filter((id) => /^\d{1,15}$/.test(id)).slice(0, 500).forEach((id) => query.append("ids[]", id));
  return csvFrom(`/customers/export?${query}`, "customers");
}
