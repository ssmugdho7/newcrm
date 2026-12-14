export type AccountGroup = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountType = { key: string; label: string; group: AccountGroup; details: string[] };
export type LedgerAccount = {
  id: number; name: string; number: string | null; type: string; group: AccountGroup; detail_type: string | null; parent_id: number | null;
  description: string | null; active: boolean; built_in: boolean; balance_cents?: number; in_use?: boolean;
};
export type ChartOfAccounts = { data: LedgerAccount[]; meta: { types: AccountType[]; groups: Record<AccountGroup, string> } };
export type EntrySource = "journal" | "transfer" | "invoice" | "credit_note" | "payment" | "expense";
export type LedgerLine = { id: number; debit_cents: number; credit_cents: number; description: string | null; account: { id: number; name: string; number: string | null; type: string } };
export type LedgerEntry = {
  id: number; date: string; source_type: EntrySource; source_id: number | null; link: { kind: "sales" | "expense"; id: number } | null; manual: boolean;
  number: string | null; memo: string | null; customer: { id: number; name: string } | null; created_by: string | null; total_cents: number; lines: LedgerLine[];
};
export type Basis = "accrual" | "cash";
export type PostingRole = "receivable" | "sales" | "discounts" | "sales_tax" | "deposit" | "expense" | "paid_from";
export type LedgerSettings = {
  basis: Basis; year_start_month: number; auto: Record<"invoice" | "credit_note" | "payment" | "expense", boolean>;
  accounts: Record<PostingRole, number | null>; effective: Record<PostingRole, number>;
  payment_methods: Record<string, number | null>; expense_categories: Record<string, number | null>;
  accounts_list: { id: number; name: string; number: string | null; type: string; group: AccountGroup; active: boolean }[];
};
export type ReportRow = { id: number | null; name: string; number: string | null; type: string; amount_cents: number; computed?: boolean };
export type ReportSection = { key: string; label: string; rows: ReportRow[]; total_cents: number };
export type ProfitAndLoss = { report: "profit-and-loss"; from: string; to: string; basis: Basis; sections: ReportSection[]; gross_profit_cents: number; operating_income_cents: number; net_income_cents: number };
export type BalanceSheet = { report: "balance-sheet"; as_of: string; basis: Basis; year_start: string; assets: ReportSection[]; liabilities: ReportSection[]; equity: ReportSection[]; total_assets_cents: number; total_liabilities_cents: number; total_equity_cents: number };
export type TrialBalance = { report: "trial-balance"; as_of: string; basis: Basis; rows: (ReportRow & { debit_cents: number; credit_cents: number })[]; total_debit_cents: number; total_credit_cents: number };
export type LedgerReportLine = { entry_id: number; date: string; number: string | null; memo: string | null; source_type: EntrySource; source_id: number | null; debit_cents: number; credit_cents: number; balance_cents: number };
export type GeneralLedger = { report: "general-ledger"; from: string; to: string; account_id: number | null; truncated: boolean; accounts: (ReportRow & { opening_cents: number; closing_cents: number; debit_cents: number; credit_cents: number; lines: LedgerReportLine[] })[] };
export type AccountingReport = ProfitAndLoss | BalanceSheet | TrialBalance | GeneralLedger;

export const reportNames = { "profit-and-loss": "Profit and loss", "balance-sheet": "Balance sheet", "trial-balance": "Trial balance", "general-ledger": "General ledger" } as const;
export type ReportName = keyof typeof reportNames;
export const sourceLabels: Record<EntrySource, string> = { journal: "Journal entry", transfer: "Transfer", invoice: "Invoice", credit_note: "Credit note", payment: "Payment", expense: "Expense" };
export const basisLabels: Record<Basis, string> = { accrual: "Accrual (when billed)", cash: "Cash (when paid)" };
export const roleLabels: Record<PostingRole, { label: string; hint: string; groups: AccountGroup[] }> = {
  receivable: { label: "Money customers owe", hint: "Invoices add to it; payments take it away.", groups: ["asset"] },
  sales: { label: "Sales income", hint: "What invoices earn, before tax.", groups: ["income"] },
  discounts: { label: "Discounts given", hint: "Discounts on invoices.", groups: ["income", "expense"] },
  sales_tax: { label: "Sales tax owed", hint: "Tax charged on invoices.", groups: ["liability"] },
  deposit: { label: "Where payments go", hint: "Unless a payment method below says otherwise.", groups: ["asset"] },
  expense: { label: "Expense account", hint: "Unless an expense category below says otherwise.", groups: ["expense"] },
  paid_from: { label: "Expenses paid from", hint: "The cash, bank or card account expenses come out of.", groups: ["asset", "liability"] },
};
export const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const accountLabel = (account: { name: string; number: string | null }) => account.number ? `${account.number} · ${account.name}` : account.name;

/** Signed cents as money: negative amounts in brackets, the accounting way. */
export function money(cents: number) {
  const text = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(cents) / 100);
  return cents < 0 ? `(${text})` : text;
}

export const isDay = (value?: string) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
