import type { SalesItem } from "./sales";
import type { VendorBillSummary, VendorQuoteSummary } from "./vendor-bills";

export type VendorType = "subcontractor" | "supplier";
export type InsuranceWarning = "missing" | "expired" | "expiring" | null;
export type Vendor = {
  id: number; type: VendorType; name: string; contact_name: string | null; email: string | null; phone: string | null; website: string | null;
  trade: string | null; license_number: string | null; insurance_expires_on: string | null; insurance_warning: InsuranceWarning;
  address: string | null; notes: string | null; active: boolean; open_orders: number | null;
  application_status?: "pending" | "approved" | "rejected" | null; applied_at?: string | null; reviewed_at?: string | null;
  portal_link?: string | null; portal_emailed_at?: string | null;
};
export type VendorFile = { id: number; name: string; size: number; uploaded_at: string | null };
export type ProjectVendor = { id: number; trade: string | null; scope: string | null; vendor: { id: number; name: string; type: VendorType; phone: string | null; email: string | null; active: boolean } | null };
export type VendorProject = { id: number; name: string; status: string; trade: string | null; scope: string | null };
export type VendorDetail = Vendor & { files: VendorFile[]; spent_cents: number; projects?: VendorProject[]; bills?: VendorBillSummary[]; quotes?: VendorQuoteSummary[]; owed_cents?: number; orders: Pick<PurchaseOrder, "id" | "number" | "title" | "status" | "total_cents" | "ordered_on" | "project">[] };

export type OrderStatus = "draft" | "sent" | "received" | "cancelled";
export type PurchaseOrder = {
  id: number; number: string; title: string; status: OrderStatus; total_cents: number; revision: number;
  ordered_on: string | null; expected_on: string | null; received_on: string | null; late: boolean;
  vendor: { id: number; name: string; type: VendorType } | null; project: { id: number; name: string } | null;
  items?: SalesItem[]; notes?: string | null; expense?: { id: number; title: string } | null; created_by?: string | null;
  vendor_message?: string | null; vendor_email?: string | null; sent_to?: string | null; last_emailed_at?: string | null;
  receipt_confirmed_at?: string | null; receipt_confirmed_by?: string | null; vendor_link?: string | null;
};
export type PurchasingItem = { id: number; code: string | null; name: string; description: string | null; category: string | null; unit: string | null; cost_cents: number; active: boolean; vendor: { id: number; name: string } | null };
export type OrderItemChoice = { id: number; code: string | null; name: string; unit: string | null; cost_cents: number; vendor_id: number | null };
export type OrderOptions = { vendors: { id: number; name: string; type: VendorType }[]; projects: { id: number; name: string }[]; items?: OrderItemChoice[] };

export const vendorTypeLabels: Record<VendorType, string> = { subcontractor: "Subcontractor", supplier: "Supplier" };
export const orderStatusLabels: Record<OrderStatus, string> = { draft: "Draft", sent: "Ordered", received: "Received", cancelled: "Cancelled" };
export const insuranceLabels: Record<Exclude<InsuranceWarning, null>, string> = { missing: "No insurance on file", expired: "Insurance expired", expiring: "Insurance expires soon" };
export const recordId = (value: string | number) => /^\d{1,15}$/.test(String(value)) ? Number(value) : null;
export const orderTone: Record<OrderStatus, string> = { draft: "pill-draft", sent: "pill-open", received: "pill-won", cancelled: "pill-closed" };
export type PublicPurchaseOrder = {
  id: number; number: string; title: string; status: OrderStatus; items: SalesItem[]; total_cents: number; ordered_on: string | null; expected_on: string | null;
  company: string; vendor: string | null; project: string | null; message: string | null; receipt_confirmed_at: string | null; receipt_confirmed_by: string | null;
};
export const applicationLabels = { pending: "Application to review", approved: "Approved application", rejected: "Rejected application" } as const;
export type VendorPortalView = {
  id: number; name: string; company: string; insurance_expires_on: string | null; insurance_warning: InsuranceWarning;
  orders: { number: string; title: string; status: OrderStatus; total_cents: number; ordered_on: string | null; expected_on: string | null; project: string | null; confirmed: boolean; link: string | null }[];
  contracts: { number: string; title: string; status: string; value_cents: number; link: string | null }[];
  bills: { number: string | null; title: string; state: "unpaid" | "partly_paid" | "paid" | "void"; amount_cents: number; paid_cents: number; balance_cents: number; billed_on: string; due_on: string | null }[];
  documents: { name: string; added_on: string | null }[];
};
