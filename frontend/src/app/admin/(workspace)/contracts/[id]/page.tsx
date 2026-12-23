import { AgreementDetailPage } from "@/components/agreements/workspace-pages";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Contract");

export default function ContractDetail(props: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  return <AgreementDetailPage kind="contract" {...props} />;
}
