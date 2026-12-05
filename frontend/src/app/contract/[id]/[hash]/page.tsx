import { PublicAgreement, publicAgreementMetadata } from "@/components/agreements/public-agreement";

export const metadata = publicAgreementMetadata;

export default function PublicContract({ params }: { params: Promise<{ id: string; hash: string }> }) {
  return <PublicAgreement kind="contract" params={params} />;
}
