import type { RepeatUnit } from "./delivery";
import type { LineTax } from "./sales";

/** A category of the company's own list: the key never changes, the name can. */
export type ExpenseCategory = { key: string; name: string };
export type Expense = {
  id: number; category: string; category_name: string; title: string; vendor: string | null; amount_cents: number; spent_on: string;
  /** The part of the amount that is tax. */
  tax_cents: number; taxes: LineTax[];
  billable: boolean; notes: string | null; reference: string | null; payment_method: ExpenseMethod | null;
  customer: { id: number; name: string } | null; project: { id: number; name: string } | null; recorded_by: string | null;
  /** The company card or account it was paid with. */
  paid_from: PaidWith | null;
  invoice: { id: number; number: string; status: string } | null; receipts: { id: number; name: string }[];
  repeat: { every: number; unit: RepeatUnit; cycles: number | null; made: number; next_on: string | null; invoice: boolean } | null;
  repeats_made: number; parent: { id: number; title: string } | null;
};
export const expenseMethods = { card: "Card", bank_transfer: "Bank transfer", check: "Check", cash: "Cash", other: "Other" } as const;
export type ExpenseMethod = keyof typeof expenseMethods;
export type PaidWith = { id: number; name: string; type: string };
export const paidWithTypes: Record<string, string> = { credit_card: "Credit cards", bank: "Bank accounts", cash: "Cash accounts" };
export type FinanceSummary = {
  year: number;
  totals: { invoiced_cents: number; collected_cents: number; expenses_cents: number; net_cents: number; outstanding_cents: number; overdue_cents: number; overdue_count: number };
  months: { month: number; invoiced_cents: number; collected_cents: number; expenses_cents: number }[];
  expense_categories: { category: string; name: string; amount_cents: number }[];
  aging: Record<"current" | "days_1_30" | "days_31_60" | "days_61_90" | "days_over_90", number>;
  top_balances: { id: number; name: string | null; balance_cents: number; invoices: number }[];
};
