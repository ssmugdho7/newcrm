import { SalesPage } from "@/components/sales/sales-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Invoices");

export default async function Invoices({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SalesPage kind="invoice" params={await searchParams} />;
}
