import { SalesPage } from "@/components/sales/sales-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Credit notes");

export default async function CreditNotes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SalesPage kind="credit_note" params={await searchParams} />;
}
