import { PublicAgreement, publicAgreementMetadata } from "@/components/agreements/public-agreement";

export const metadata = publicAgreementMetadata;

export default function PublicProposal({ params }: { params: Promise<{ id: string; hash: string }> }) {
  return <PublicAgreement kind="proposal" params={params} />;
}
