import { AgreementDetailPage } from "@/components/agreements/workspace-pages";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Proposal");

export default function ProposalDetail(props: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  return <AgreementDetailPage kind="proposal" {...props} />;
}
