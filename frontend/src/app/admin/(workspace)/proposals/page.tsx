import { AgreementsPage } from "@/components/agreements/agreements-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Proposals");

export default async function Proposals({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AgreementsPage kind="proposal" params={await searchParams} />;
}
