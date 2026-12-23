import { isDay, isTableReport } from "@/lib/accounting";
import { csvFrom } from "@/lib/csv-proxy";

/** One of the table reports as a CSV file, for the dates in the address. */
export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  if (!isTableReport(report)) return new Response("Not found.", { status: 404 });
  const url = new URL(request.url), one = (name: string) => url.searchParams.get(name) ?? "";
  const query = Object.entries({ from: isDay(one("from")), to: isDay(one("to")), basis: ["cash", "accrual"].includes(one("basis")) ? one("basis") : "", account: /^\d{1,15}$/.test(one("account")) ? one("account") : "" }).filter(([, value]) => value);
  return csvFrom(`/accounting/reports/${report}/csv?${new URLSearchParams(query)}`, report);
}
