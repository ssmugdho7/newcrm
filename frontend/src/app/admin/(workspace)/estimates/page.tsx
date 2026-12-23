import { SalesPage } from "@/components/sales/sales-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Estimates");

export default async function Estimates({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SalesPage kind="estimate" params={await searchParams} />;
}
