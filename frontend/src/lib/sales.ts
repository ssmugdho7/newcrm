import { intlLocale, type Locale } from "./i18n";
export type LineTax = { name: string; rate_milli: number };
export type SalesItem = {
  description: string; quantity: number; unit_cents: number; taxes?: LineTax[];
  /** The longer text under the line's name, and what the quantity counts. */
  details?: string; unit?: string;
  /** Offered beside the rest. Only a selected one counts in the total. */
  optional?: boolean; selected?: boolean;
};
export const leftOut = (item: { optional?: boolean; selected?: boolean }) => Boolean(item.optional) && !item.selected;
export type TaxRow = LineTax & { cents: number };
export type TaxRate = LineTax & { id: number; archived: boolean };
export type NumberingFormat = "number" | "year_number" | "number_yy" | "number_mm_yy";
export type Numbering = { prefix: string; next_number: number; padding: number; format: NumberingFormat; preview: string };
export type CompanyProfile = { name: string | null; address: string | null; phone: string | null; email: string | null; website: string | null; tax_id: string | null; logo: string | null };
export type PdfLayout = {
  paper: "letter" | "a4" | "legal"; orientation: "portrait" | "landscape"; font_size: "small" | "normal" | "large";
  heading_color: string; show_status: boolean; page_numbers: boolean; footer: string; signing_record: "top" | "bottom";
};
export type SalesSettings = { company: CompanyProfile; pdf_layout: PdfLayout; taxes: TaxRate[]; numbering: Record<SalesKind, Numbering>; defaults: SalesDefaults };
/** The notes and terms a new document starts with. */
export type SalesDefaults = Partial<Record<SalesKind, { notes: string | null; terms: string | null }>>;
export type SalesContact = { id: number; name: string; email: string; usual: boolean };
type Named = { id: number; name: string };
export type SalesOptions = { team: Named[]; projects: Named[]; contacts: SalesContact[]; defaults: SalesDefaults };
export const pdfPapers: Record<PdfLayout["paper"], string> = { letter: "US Letter (8.5 × 11 in)", a4: "A4 (210 × 297 mm)", legal: "US Legal (8.5 × 14 in)" };
export const pdfFontSizes: Record<PdfLayout["font_size"], string> = { small: "Small", normal: "Normal", large: "Large" };
export const companyLogoTypes = ["image/png", "image/jpeg"];
export const companyLogoMaxBytes = 300 * 1024;
export const numberingFormats: Record<NumberingFormat, string> = { number: "Number (INV-000123)", year_number: "Year and number (INV-2026/000123)", number_yy: "Number and year (INV-000123-26)", number_mm_yy: "Number, month and year (INV-000123-12-26)" };
/** 8875 → "8.875%". */
export const formatRate = (milli: number) => `${Number((milli / 1000).toFixed(3))}%`;
export const taxLabel = (tax: LineTax) => `${tax.name} ${formatRate(tax.rate_milli)}`;
/** Up to two decimals, without trailing zeros. */
export const formatQuantity = (quantity: number) => String(Number(quantity.toFixed(2)));
/** Mirrors the API: quantity (two decimals) × unit price, rounded to the cent. */
export const lineCents = (quantity: number, unitCents: number) => {
  const hundredths = Math.round(quantity * 100);
  return Number.isFinite(hundredths * unitCents) ? Math.floor((hundredths * unitCents + 50) / 100) : 0;
};
export type PaymentStatus = "unpaid" | "partial" | "paid" | "overdue";
export type Recurrence = "monthly" | "quarterly" | "yearly";
export type SalesPayment = { id: number; amount_cents: number; paid_on: string; method: PaymentMethod | "credit"; reference: string | null; note: string | null; recorded_by: string | null; credit_note_id?: number | null };
export type SalesKind = "estimate" | "invoice" | "credit_note";
export type Installment = { label: string; percent_bp: number | null; fixed_cents?: number | null; due_days: number | null; due_date: string | null; amount_cents: number; paid_cents: number; status: "unpaid" | "partial" | "paid" | "overdue" };
/** Common splits offered in the editor. */
export type SchedulePresetStep = { label: string; type?: "percent" | "amount"; percent: string; days: string };
export const schedulePresets: { label: string; steps: SchedulePresetStep[] }[] = [
  { label: "50% deposit, 50% on completion", steps: [{ label: "Deposit", percent: "50", days: "0" }, { label: "Balance on completion", percent: "50", days: "" }] },
  { label: "Down payment today, then 50/50", steps: [{ label: "Down payment", type: "amount", percent: "", days: "0" }, { label: "Halfway", percent: "50", days: "30" }, { label: "Balance on completion", percent: "50", days: "" }] },
  { label: "Deposit, progress, balance (30/40/30)", steps: [{ label: "Deposit", percent: "30", days: "0" }, { label: "Progress payment", percent: "40", days: "30" }, { label: "Balance on completion", percent: "30", days: "" }] },
];
export type SalesDocument = {
  id: number; number: string; kind: SalesKind; status: "draft" | "published" | "void";
  title: string; notes?: string | null; items?: SalesItem[]; schedule?: Installment[]; tax_breakdown?: TaxRow[];
  subtotal_cents: number; discount_cents: number; discount_percent_bp?: number | null; tax_basis_points: number; tax_cents: number; adjustment_cents?: number; total_cents: number;
  paid_cents: number; balance_cents: number; due_now_cents?: number; payment_status: PaymentStatus | null;
  issue_date: string | null; due_date: string | null;
  recurrence?: Recurrence | null; next_recurs_on?: string | null; recurrence_ends_on?: string | null;
  revision: number; customer?: { id: number; name: string }; public_path?: string | null;
  source?: { id: number; number: string; kind: "estimate" | "invoice" };
  converted_invoice?: { id: number; number: string };
  payments?: SalesPayment[];
  credit_left_cents?: number;
  applied_to?: { id: number; amount_cents: number; paid_on: string; invoice: { id: number; number: string } | null }[];
  published_at: string | null;
  reference: string | null; terms?: string | null; billing_address?: string | null; shipping_address?: string | null;
  /** Staff only. */
  admin_note?: string | null; reminders_paused?: boolean; last_emailed_at?: string | null; project?: Named | null; contract?: { id: number; number: string; title: string }; sale_agent?: Named | null;
  /** An estimate: what the customer answered, and whether they still can. */
  answer?: "accepted" | "declined" | null; expired?: boolean; can_answer?: boolean;
  signed?: { name: string | null; at: string | null; signature: string | null; email?: string | null; ip?: string | null };
};
export const salesKinds = ["estimate", "invoice", "credit_note"] as const;
/** Each kind's own list. */
export const salesBase: Record<SalesKind, string> = { estimate: "/admin/estimates", invoice: "/admin/invoices", credit_note: "/admin/credit-notes" };
export const salesPlural: Record<SalesKind, string> = { estimate: "Estimates", invoice: "Invoices", credit_note: "Credit notes" };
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
export function formatDay(day: string | null | undefined, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }, locale: Locale = "en") {
  if (!day) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}

/** Whole dollars and cents from text; null when not a valid amount. */
export function parseCents(raw: string): number | null {
  const value = raw.trim().replace(/[$,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, decimal = ""] = value.split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
}

/** Mirrors the API's totals so the editor can preview them. Line taxes, when any line has them, replace the document rate. */
export function previewTotals(all: { quantity: number; unit_cents: number; taxes?: LineTax[]; optional?: boolean; selected?: boolean }[], discountCents: number, taxBasisPoints: number, adjustmentCents = 0) {
  const lines = all.filter((line) => !leftOut(line));
  const amounts = lines.map((line) => lineCents(line.quantity, line.unit_cents));
  const subtotal = amounts.reduce((sum, amount) => sum + amount, 0);
  const discount = Math.min(Math.max(discountCents, 0), subtotal);
  const groups = new Map<string, TaxRow>();
  lines.forEach((line, index) => (line.taxes ?? []).forEach((tax) => {
    const key = `${tax.name}|${tax.rate_milli}`;
    const group = groups.get(key) ?? { ...tax, cents: 0 };
    group.cents += amounts[index];
    groups.set(key, group);
  }));
  const share = subtotal > 0 ? (subtotal - discount) / subtotal : 0;
  const taxes = [...groups.values()].map((group) => ({ ...group, cents: Math.round(group.cents * share * group.rate_milli / 100000) }));
  const tax = groups.size ? taxes.reduce((sum, row) => sum + row.cents, 0) : Math.floor(((subtotal - discount) * taxBasisPoints + 5000) / 10000);
  return { subtotal, discount, tax, taxes, adjustment: adjustmentCents, total: subtotal - discount + tax + adjustmentCents };
}

/** Reads a signed amount like "-12.50" or "40" as cents, or null when it isn't one. */
export function parseSignedCents(raw: string): number | null {
  const value = raw.trim().replace(/[$,\s]/g, "").replace(/^\u2212/, "-");
  if (value === "" || value === "-") return 0;
  if (!/^-?\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const negative = value.startsWith("-");
  const cents = parseCents(negative ? value.slice(1) : value);
  return cents === null ? null : negative ? -cents : cents;
}

/** What each instalment comes to: fixed amounts first, percentages share the rest. Mirrors the API. */
export function instalmentAmounts(steps: { type: "percent" | "amount"; cents: number; percent: number }[], total: number) {
  const amounts = steps.map(() => 0);
  let left = total;
  steps.forEach((step, index) => { if (step.type === "amount") { amounts[index] = Math.min(step.cents, Math.max(left, 0)); left -= amounts[index]; } });
  const percentSteps = steps.map((step, index) => step.type === "percent" ? index : -1).filter((index) => index >= 0);
  if (!percentSteps.length) { if (steps.length) amounts[steps.length - 1] += left; return amounts; }
  const remainder = left;
  percentSteps.forEach((index, position) => {
    amounts[index] = position === percentSteps.length - 1 ? left : Math.floor(remainder * Math.round(steps[index].percent * 100) / 10000);
    left -= amounts[index];
  });
  return amounts;
}

export function todayInNewYork() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}
