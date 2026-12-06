import type { VendorType } from "./purchasing";

export type BillState = "unpaid" | "partly_paid" | "paid" | "void";
export type BillFilter = "open" | "overdue" | BillState;
export type BillPaymentMethod = "bank_transfer" | "check" | "card" | "cash" | "other";
export type VendorBillSummary = {
  id: number; number: string | null; title: string; state: BillState; amount_cents: number; paid_cents: number; balance_cents: number;
  billed_on: string; due_on: string | null; overdue: boolean;
};
export type VendorBill = VendorBillSummary & {
  revision: number; vendor: { id: number; name: string; type: VendorType } | null; project: { id: number; name: string } | null;
  notes?: string | null; order?: { id: number; number: string; title: string; booked: boolean } | null; expense?: { id: number; title: string } | null;
  payments?: { id: number; amount_cents: number; paid_on: string; method: BillPaymentMethod; reference: string | null; recorded_by: string | null }[];
  created_by?: string | null;
};
export type BillOptions = {
  vendors: { id: number; name: string; type: VendorType }[]; projects: { id: number; name: string }[];
  orders: { id: number; number: string; title: string; vendor_id: number; project_id: number | null; total_cents: number }[]; methods: BillPaymentMethod[];
};

export type QuoteStatus = "received" | "accepted" | "declined";
export type VendorQuote = {
  id: number; number: string | null; title: string; status: QuoteStatus; amount_cents: number; revision: number; expired: boolean;
  quoted_on: string | null; valid_until: string | null;
  vendor: { id: number; name: string; type: VendorType; active: boolean } | null; project: { id: number; name: string } | null;
  notes?: string | null; order?: { id: number; number: string; title: string; status: string } | null; created_by?: string | null;
};
export type VendorQuoteSummary = Pick<VendorQuote, "id" | "number" | "title" | "status" | "amount_cents" | "quoted_on">;

export const billStateLabels: Record<BillState, string> = { unpaid: "Unpaid", partly_paid: "Partly paid", paid: "Paid", void: "Void" };
export const billFilterLabels: Record<BillFilter, string> = { open: "Still owed", overdue: "Overdue", ...billStateLabels };
export const billTone: Record<BillState, string> = { unpaid: "pill-open", partly_paid: "pill-draft", paid: "pill-won", void: "pill-closed" };
export const paymentMethodLabels: Record<BillPaymentMethod, string> = { bank_transfer: "Bank transfer", check: "Check", card: "Card", cash: "Cash", other: "Other" };
export const quoteStatusLabels: Record<QuoteStatus, string> = { received: "Received", accepted: "Accepted", declined: "Declined" };
export const quoteTone: Record<QuoteStatus, string> = { received: "pill-open", accepted: "pill-won", declined: "pill-closed" };
