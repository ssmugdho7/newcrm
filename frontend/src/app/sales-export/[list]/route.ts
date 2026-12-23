import { csvFrom } from "@/lib/csv-proxy";
import { paymentMethodLabels, salesBase, salesKinds } from "@/lib/sales";
import { paymentParams, readPaymentFilters, readSalesFilters, salesQuery } from "@/lib/sales-list";

/** Estimates, invoices, credit notes or payments as a CSV file, with the filters in the address. */
export async function GET(request: Request, { params }: { params: Promise<{ list: string }> }) {
  const { list } = await params;
  const address = Object.fromEntries(new URL(request.url).searchParams);
  if (list === "payments") return csvFrom(`/sales/payments/export?${paymentParams(readPaymentFilters(address, Object.keys(paymentMethodLabels)))}`, list);
  const kind = salesKinds.find((name) => salesBase[name] === `/admin/${list}`);
  if (!kind) return new Response("Not found.", { status: 404 });
  return csvFrom(`/sales/documents/export?${salesQuery(kind, readSalesFilters(kind, address))}`, list);
}
