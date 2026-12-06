export type VendorContractStatus = "draft" | "sent" | "signed" | "declined" | "cancelled";

export const vendorContractStatuses: Record<VendorContractStatus, string> = {
  draft: "Draft", sent: "Waiting for signature", signed: "Signed", declined: "Declined", cancelled: "Cancelled",
};
export const vendorContractTone: Record<VendorContractStatus, string> = {
  draft: "pill-draft", sent: "pill-open", signed: "pill-won", declined: "pill-closed", cancelled: "pill-closed",
};

export type VendorContractSummary = {
  id: number; number: string; title: string; status: VendorContractStatus; value_cents: number;
  starts_on: string | null; ends_on: string | null;
  vendor: { id: number; name: string } | null; project: { id: number; name: string } | null;
  vendor_signed_at: string | null; company_signed_at: string | null;
};
export type VendorContract = VendorContractSummary & {
  body: string; revision: number; vendor_email: string | null; sent_at: string | null; last_emailed_at: string | null;
  public_path: string | null; vendor_signer_name: string | null; vendor_signer_email: string | null; vendor_signature: string | null;
  declined_at: string | null; company_signer_name: string | null; company_signature: string | null;
  created_by: { id: number; name: string } | null;
};
export type PublicVendorContract = {
  id: number; number: string; title: string; status: VendorContractStatus; body: string; value_cents: number;
  starts_on: string | null; ends_on: string | null; company: string; vendor: string | null; project: string | null;
  vendor_signer_name: string | null; vendor_signed_at: string | null; vendor_signature: string | null;
  company_signer_name: string | null; company_signed_at: string | null; company_signature: string | null; can_answer: boolean;
};
export type VendorContractTemplate = { id: number; name: string; body: string };
export type VendorContractOptions = {
  vendors: { id: number; name: string; type: string }[]; projects: { id: number; name: string }[];
  templates: { id: number; name: string }[]; placeholders: string[];
};
