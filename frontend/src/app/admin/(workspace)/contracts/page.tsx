import { AgreementsPage } from "@/components/agreements/agreements-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Contracts");

export default async function Contracts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AgreementsPage kind="contract" params={await searchParams} />;
}
