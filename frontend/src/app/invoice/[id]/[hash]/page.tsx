import { PublicDocument, publicDocumentMetadata } from "@/components/sales/public-document";

export const metadata = publicDocumentMetadata;

export default function PublicInvoice({ params }: { params: Promise<{ id: string; hash: string }> }) {
  return <PublicDocument kind="invoice" params={params} />;
}
