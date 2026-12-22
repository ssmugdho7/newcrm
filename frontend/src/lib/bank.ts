import type { AccountChoice, EntrySource } from "./accounting";

type AccountRef = { id: number; name: string; number: string | null };
export type BankFeed = {
  id: number; name: string; mask: string | null; kind: "bank" | "credit_card" | null; connection_id: number | null; account: AccountRef | null; start_date: string | null;
  bank_balance_cents: number | null; balance_at: string | null; book_balance_cents: number | null; review_count: number; sorted_count: number; last_transaction_on: string | null;
};
export type BankConnection = { id: number; name: string | null; status: "active" | "needs_login" | "error"; problem: string | null; synced_at: string | null };
export type FeedAccount = AccountRef & { type: string; connected: boolean };
export type BankOverview = { data: BankFeed[]; meta: { connections: BankConnection[]; accounts: FeedAccount[]; plaid_ready: boolean; plaid_test_mode: boolean; can_connect: boolean } };

/** An entry already in the books that a bank transaction could be. Amounts are signed: money in is positive. */
export type BankCandidate = {
  entry_id: number; account_id: number; date: string; source_type: EntrySource; number: string | null; memo: string | null; customer: string | null;
  account: AccountRef; amount_cents: number;
};
export type BankTransaction = {
  id: number; date: string; description: string; amount_cents: number; category: string | null; check_number: number | null;
  status: "review" | "matched" | "added" | "excluded"; note: string | null;
  bank_change: { removed?: boolean; posted_on?: string; amount_cents?: number; description?: string } | null;
  entry_id: number | null; matched: { entry_id: number | null; memo: string | null; number: string | null; date: string | null; source_type: EntrySource; amount_cents: number }[];
  posted_to: { name: string; number: string | null }[]; sorted_by: string | null; sorted_at: string | null;
  match?: BankCandidate | null; possible?: number; suggested_account_id?: number | null;
};
export type BankListing = { data: BankTransaction[]; meta: { current_page: number; last_page: number; total: number; accounts: AccountChoice[] } };
export type BankDetail = { data: BankTransaction & { feed: { id: number; name: string; mask: string | null }; candidates: BankCandidate[] }; meta: { accounts: AccountChoice[] } };

export const bankViews = { review: "To sort", sorted: "Sorted", excluded: "Left out" } as const;
export type BankView = keyof typeof bankViews;
export const feedName = (feed: { name: string; mask: string | null }) => feed.mask ? `${feed.name} ••${feed.mask}` : feed.name;
