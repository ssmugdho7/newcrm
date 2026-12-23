import { NewAgreementPage } from "@/components/agreements/workspace-pages";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("New proposal");

export default function NewProposal({ searchParams }: { searchParams: Promise<{ customer?: string; lead?: string; project?: string }> }) {
  return <NewAgreementPage kind="proposal" searchParams={searchParams} />;
}
