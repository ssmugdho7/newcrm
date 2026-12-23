export const expenseCategories = {
  materials: "Materials", labor: "Labor", subcontractor: "Subcontractors", equipment: "Equipment rental", permits: "Permits and fees",
  vehicle: "Vehicle and fuel", travel: "Travel", office: "Office", marketing: "Marketing", software: "Software", other: "Other",
} as const;
export type ExpenseCategory = keyof typeof expenseCategories;
export type Expense = {
  id: number; category: ExpenseCategory; title: string; vendor: string | null; amount_cents: number; spent_on: string;
  billable: boolean; notes: string | null; customer: { id: number; name: string } | null; project: { id: number; name: string } | null; recorded_by: string | null;
  /** The company card or account it was paid with. */
  paid_from: PaidWith | null;
};
export type PaidWith = { id: number; name: string; type: string };
export const paidWithTypes: Record<string, string> = { credit_card: "Credit cards", bank: "Bank accounts", cash: "Cash accounts" };
export type FinanceSummary = {
  year: number;
  totals: { invoiced_cents: number; collected_cents: number; expenses_cents: number; net_cents: number; outstanding_cents: number; overdue_cents: number; overdue_count: number };
  months: { month: number; invoiced_cents: number; collected_cents: number; expenses_cents: number }[];
  expense_categories: { category: ExpenseCategory; amount_cents: number }[];
  aging: Record<"current" | "days_1_30" | "days_31_60" | "days_61_90" | "days_over_90", number>;
  top_balances: { id: number; name: string | null; balance_cents: number; invoices: number }[];
};
