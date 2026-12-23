import { ContractsPage } from "@/components/agreements/contracts-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Contracts");

export default async function Contracts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ContractsPage params={await searchParams} />;
}
