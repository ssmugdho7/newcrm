import { AgreementPreviewPage } from "@/components/agreements/workspace-pages";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Contract preview");

export default function Preview(props: { params: Promise<{ id: string }> }) {
  return <AgreementPreviewPage kind="contract" {...props} />;
}
