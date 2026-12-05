export type SalesItem = { description: string; quantity: number; unit_cents: number };
export type PaymentStatus = "unpaid" | "partial" | "paid" | "overdue";
export type Recurrence = "monthly" | "quarterly" | "yearly";
export type SalesPayment = { id: number; amount_cents: number; paid_on: string; method: PaymentMethod | "credit"; reference: string | null; note: string | null; recorded_by: string | null; credit_note_id?: number | null };
export type SalesKind = "estimate" | "invoice" | "credit_note";
export type Installment = { label: string; percent_bp: number; due_days: number | null; due_date: string | null; amount_cents: number; paid_cents: number; status: "unpaid" | "partial" | "paid" | "overdue" };
/** Common splits offered in the editor. */
export const schedulePresets: { label: string; steps: { label: string; percent: string; days: string }[] }[] = [
  { label: "50% deposit, 50% on completion", steps: [{ label: "Deposit", percent: "50", days: "0" }, { label: "Balance on completion", percent: "50", days: "" }] },
  { label: "Deposit, progress, balance (30/40/30)", steps: [{ label: "Deposit", percent: "30", days: "0" }, { label: "Progress payment", percent: "40", days: "30" }, { label: "Balance on completion", percent: "30", days: "" }] },
];
export type SalesDocument = {
  id: number; number: string; kind: SalesKind; status: "draft" | "published" | "void";
  title: string; notes?: string | null; items?: SalesItem[]; schedule?: Installment[];
  subtotal_cents: number; discount_cents: number; tax_basis_points: number; tax_cents: number; total_cents: number;
  paid_cents: number; balance_cents: number; payment_status: PaymentStatus | null;
  issue_date: string | null; due_date: string | null;
  recurrence?: Recurrence | null; next_recurs_on?: string | null; recurrence_ends_on?: string | null;
  revision: number; customer?: { id: number; name: string }; public_path?: string | null;
  source?: { id: number; number: string; kind: "estimate" | "invoice" };
  converted_invoice?: { id: number; number: string };
  payments?: SalesPayment[];
  credit_left_cents?: number;
  applied_to?: { id: number; amount_cents: number; paid_on: string; invoice: { id: number; number: string } | null }[];
  published_at: string | null;
};
export const salesLabels = { estimate: "Estimate", invoice: "Invoice", credit_note: "Credit note", draft: "Draft", published: "Published", void: "Void" };
export const paymentLabels: Record<PaymentStatus, string> = { unpaid: "Unpaid", partial: "Partly paid", paid: "Paid", overdue: "Overdue" };
export const recurrenceLabels: Record<Recurrence, string> = { monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" };
export const paymentMethods = { bank_transfer: "Bank transfer", card: "Card", check: "Check", cash: "Cash", square: "Square", other: "Other" } as const;
export type PaymentMethod = keyof typeof paymentMethods;
/** For display: includes credit notes applied to an invoice, which are never entered by hand. */
export const paymentMethodLabels: Record<string, string> = { ...paymentMethods, credit: "Credit note" };

const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const usd = (cents: number) => formatter.format(cents / 100);
/** Short axis labels ($0, $950, $12K, $1.5M). Hand-rolled so server and browser render the same text. */
export function usdShort(cents: number) {
  const dollars = Math.round(cents / 100);
  const trim = (value: number) => String(Math.round(value * 10) / 10);
  if (Math.abs(dollars) >= 1_000_000) return `$${trim(dollars / 1_000_000)}M`;
  if (Math.abs(dollars) >= 1_000) return `$${trim(dollars / 1_000)}K`;
  return `$${dollars}`;
}

/** Calendar dates from the API (YYYY-MM-DD) have no time zone; format them as-is. */
export function formatDay(day: string | null | undefined, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  if (!day) return "";
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}

/** Whole dollars and cents from text; null when not a valid amount. */
export function parseCents(raw: string): number | null {
  const value = raw.trim().replace(/[$,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, decimal = ""] = value.split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
}

/** Mirrors the API's totals so the editor can preview them. */
export function previewTotals(lines: { quantity: number; unit_cents: number }[], discountCents: number, taxBasisPoints: number) {
  const subtotal = lines.reduce((sum, line) => sum + (Number.isFinite(line.quantity * line.unit_cents) ? line.quantity * line.unit_cents : 0), 0);
  const discount = Math.min(Math.max(discountCents, 0), subtotal);
  const tax = Math.floor(((subtotal - discount) * taxBasisPoints + 5000) / 10000);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}

export function todayInNewYork() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}
