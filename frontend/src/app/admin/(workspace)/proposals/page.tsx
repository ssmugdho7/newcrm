import { ProposalsPage } from "@/components/proposals/proposals-page";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Proposals");

export default async function Proposals({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ProposalsPage params={await searchParams} />;
}
