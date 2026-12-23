export type StatementLine = { date: string; id: number; type: "invoice" | "payment" | "credit_note"; document_id: number; description: string; amount_cents: number; balance_cents: number };
export type Statement = {
  customer: { id: number; name: string }; from: string; to: string;
  opening_balance_cents: number; invoiced_cents: number; paid_cents: number; credited_cents: number; balance_due_cents: number;
  /** What is still unpaid today, by how late it is. */
  aging?: { current: number; days_30: number; days_60: number; older: number };
  lines: StatementLine[];
};

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));

/** The period asked for in the address, or this year so far (New York time). */
export function statementRange(query: { from?: string; to?: string }, today: string) {
  const to = isDay(query.to) ? query.to : today;
  const from = isDay(query.from) && query.from <= to ? query.from : `${to.slice(0, 4)}-01-01`;
  return { from, to };
}
