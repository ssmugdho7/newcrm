export type TagRecord = "customer" | "project" | "task" | "estimate" | "invoice" | "credit_note" | "contract" | "proposal" | "ticket";
/** What the tag list endpoint takes: one kind, or a list page that mixes kinds. */
export type TagList = TagRecord | "sales" | "agreements";
export type TagUse = { tag: string; uses: number };

/** The staff list each kind of record lives in, which filters by ?tag=. */
export const tagListPath: Record<TagRecord, string> = {
  customer: "/admin/customers", project: "/admin/projects", task: "/admin/tasks", estimate: "/admin/sales", invoice: "/admin/sales",
  credit_note: "/admin/sales", contract: "/admin/agreements", proposal: "/admin/agreements", ticket: "/admin/support",
};
export const tagListOf: Record<TagRecord, TagList> = {
  customer: "customer", project: "project", task: "task", estimate: "sales", invoice: "sales", credit_note: "sales",
  contract: "agreements", proposal: "agreements", ticket: "ticket",
};

export const MAX_TAGS = 20;
/** A tag from the address bar, as the API accepts it. */
export const tagParam = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 40) : "");
