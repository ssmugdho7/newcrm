import { expenseMethods } from "./finance";
import type { Direction } from "./list-view";

/** The Expenses page: its shortcuts, what the address can hold and what the API takes. */
export const expenseStates = { billable: "Billable", non_billable: "Non billable", unbilled: "Not invoiced", billed: "Billed", repeating: "Repeating", no_receipt: "Without a receipt" } as const;
export type ExpenseState = keyof typeof expenseStates;
export const expenseSorts = ["number", "category", "amount", "name", "date", "project", "customer", "reference", "method"] as const;
export type ExpenseSort = (typeof expenseSorts)[number];
type Sum = { count: number; cents: number };
export type ExpenseSummary = { total: Sum; states: Record<ExpenseState, Sum>; years: number[] };

export type ExpenseFilters = {
  q: string; year: string; state: string; category: string; method: string; paid_with: string; customer: string; project: string; parent: string;
  from: string; to: string; amount_from: string; amount_to: string; sort?: ExpenseSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const day = /^\d{4}-\d{2}-\d{2}$/, id = /^\d{1,15}$/, amount = /^\d{1,9}(\.\d{1,2})?$/;

export function readExpenseFilters(params: Params): ExpenseFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const known = (name: string, list: object) => Object.hasOwn(list, one(params[name])) ? one(params[name]) : "";
  const sort = expenseSorts.find((name) => name === one(params.sort));
  return {
    q: one(params.q).trim().slice(0, 100), year: pick("year", /^20\d{2}$/), state: known("state", expenseStates), category: pick("category", /^[a-z0-9_]{1,30}$/), method: known("method", expenseMethods),
    paid_with: pick("paid_with", id), customer: pick("customer", id), project: pick("project", id), parent: pick("parent", id),
    from: pick("from", day), to: pick("to", day), amount_from: pick("amount_from", amount), amount_to: pick("amount_to", amount),
    ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const expenseParams = (filters: Partial<ExpenseFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

/** The filters as the API takes them: amounts in cents. */
export function expenseQuery({ sort, dir, ...rest }: ExpenseFilters) {
  const query = expenseParams(rest);
  for (const name of ["amount_from", "amount_to"] as const) if (rest[name]) query.set(name, String(Math.round(Number(rest[name]) * 100)));
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box and the totals show themselves. */
export const expenseFiltersOn = (filters: ExpenseFilters) => [filters.category, filters.method, filters.paid_with, filters.from || filters.to, filters.amount_from || filters.amount_to].filter(Boolean).length;
