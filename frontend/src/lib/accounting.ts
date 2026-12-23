import { intlLocale, type Locale } from "./i18n";

export type AccountGroup = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountType = { key: string; label: string; group: AccountGroup; details: string[] };
export type LedgerAccount = {
  id: number; name: string; number: string | null; type: string; group: AccountGroup; detail_type: string | null; parent_id: number | null;
  description: string | null; active: boolean; built_in: boolean; balance_cents?: number; in_use?: boolean;
};
export type ChartOfAccounts = { data: LedgerAccount[]; meta: { types: AccountType[]; groups: Record<AccountGroup, string> } };
export type EntrySource = "journal" | "transfer" | "invoice" | "credit_note" | "payment" | "expense" | "check" | "bank";
export type LedgerLine = { id: number; debit_cents: number; credit_cents: number; description: string | null; reconciled?: boolean; account: { id: number; name: string; number: string | null; type: string } };
export type LedgerEntry = {
  id: number; date: string; source_type: EntrySource; source_id: number | null; link: { kind: "sales" | "expense" | "check" | "bank"; id: number } | null; manual: boolean;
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
/** A report that is one or more plain tables (App\\Support\\Ledger\\TableReports). "word" and headings are this app's own words, to translate. */
export type ReportTable = {
  title: string; own: boolean; columns: { key: string; label: string; type: "text" | "word" | "day" | "money" | "count" }[];
  rows: ReportTableRow[]; total: ReportTableRow | null;
};
export type ReportTableRow = { [key: string]: string | number | null | undefined | ReportLink; link?: ReportLink };
export type ReportLink = { kind: "account" | "entry" | "customer" | "vendor" | "sales"; id: number | null };
export type TableReport = { report: TableReportName; tables: ReportTable[]; truncated?: boolean; basis?: Basis } & ({ from: string; to: string } | { as_of: string });
export type AccountingReport = ProfitAndLoss | BalanceSheet | TrialBalance | GeneralLedger | TableReport;

export const reportNames = { "profit-and-loss": "Profit and loss", "balance-sheet": "Balance sheet", "trial-balance": "Trial balance", "general-ledger": "General ledger" } as const;
export const tableReportNames = {
  "credit-cards": "Credit cards", "expenses-by-vendor": "Expenses by vendor", "money-in-and-out": "Money in and out", "monthly-profit-and-loss": "Profit and loss by month",
  "receivables-ageing": "Who owes us", "payables-ageing": "Whom we owe", "sales-by-customer": "Sales by customer", "sales-tax": "Sales tax",
} as const;
export type TableReportName = keyof typeof tableReportNames;
export type ReportName = keyof typeof reportNames | TableReportName;
export const isTableReport = (name: string): name is TableReportName => name in tableReportNames;
/** Reports about one day instead of a period. */
export const dayReports: ReportName[] = ["balance-sheet", "trial-balance", "receivables-ageing", "payables-ageing"];
export const basisReports: ReportName[] = ["profit-and-loss", "balance-sheet", "trial-balance", "monthly-profit-and-loss"];
export const sourceLabels: Record<EntrySource, string> = { journal: "Journal entry", transfer: "Transfer", invoice: "Invoice", credit_note: "Credit note", payment: "Payment", expense: "Expense", check: "Check", bank: "Bank transaction" };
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

export type AccountChoice = { id: number; name: string; number: string | null; type: string; group: AccountGroup; active: boolean };
export type CheckLine = { account_id: number; amount_cents: number; description: string | null; account: { id: number; name: string; number: string | null } | null };
export type LedgerCheck = {
  id: number; check_number: number; date: string; payee: string; amount_cents: number; memo: string | null; status: "issued" | "void";
  bank: { id: number; name: string; number: string | null } | null; entry_id: number | null;
  payee_address?: string | null; vendor?: { id: number; name: string } | null; amount_words?: string; lines?: CheckLine[];
  reconciled?: boolean; voided_at?: string | null; created_by?: string | null;
};
export type CheckOptions = {
  banks: { id: number; name: string; number: string | null; active: boolean; next_check_number: number }[];
  accounts: AccountChoice[]; vendors: { id: number; name: string; address: string | null }[];
};
export type ReconcileAccount = {
  id: number; name: string; number: string | null; type: string; active: boolean; balance_cents: number;
  last_reconciled: { id: number; statement_date: string; statement_balance_cents: number } | null; in_progress_id: number | null;
};
export type ReconciliationSummary = {
  id: number; account_id: number; statement_date: string; statement_balance_cents: number; opening_balance_cents: number;
  status: "in_progress" | "finished"; finished_at: string | null; finished_by: string | null;
};
export type ReconcileLine = { id: number; entry_id: number; date: string; number: string | null; memo: string | null; description: string | null; source_type: EntrySource; amount_cents: number; cleared: boolean; on_feed?: boolean };
export type Reconciliation = ReconciliationSummary & {
  account: { id: number; name: string; number: string | null; type: string };
  cleared_balance_cents: number; difference_cents: number; changed: boolean; can_undo: boolean; truncated: boolean; lines: ReconcileLine[];
};
export type BudgetSummary = { id: number; name: string; year_start: string; year_end: string; updated_at: string | null; income_cents?: number; expense_cents?: number };
export type BudgetRow = { id: number; name: string; number: string | null; type: string; group: "income" | "expense"; active: boolean; amounts: number[]; actuals: number[]; budget_cents: number; actual_cents: number };
export type Budget = BudgetSummary & { basis: Basis; months: string[]; rows: BudgetRow[] };

export const exportFiles = {
  "journal-iif": { label: "Journal for QuickBooks Desktop (.iif)", dated: true },
  "journal-csv": { label: "Journal for QuickBooks Online (.csv)", dated: true },
  "accounts-iif": { label: "Chart of accounts for QuickBooks Desktop (.iif)", dated: false },
  "accounts-csv": { label: "Chart of accounts as a spreadsheet (.csv)", dated: false },
} as const;
export type ExportFile = keyof typeof exportFiles;

/** "2026-03" as "Mar". */
export const monthShort = (month: string, locale: Locale = "en") => new Date(`${month}-01T12:00:00Z`).toLocaleString(intlLocale(locale), { month: "short", timeZone: "UTC" });
