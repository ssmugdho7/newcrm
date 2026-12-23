import { AgreementPreviewPage } from "@/components/agreements/workspace-pages";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Proposal preview");

export default function Preview(props: { params: Promise<{ id: string }> }) {
  return <AgreementPreviewPage kind="proposal" {...props} />;
}
