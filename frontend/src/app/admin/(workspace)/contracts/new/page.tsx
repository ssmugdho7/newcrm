import { NewAgreementPage } from "@/components/agreements/workspace-pages";
import { translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("New contract");

export default function NewContract({ searchParams }: { searchParams: Promise<{ customer?: string; lead?: string; project?: string }> }) {
  return <NewAgreementPage kind="contract" searchParams={searchParams} />;
}
