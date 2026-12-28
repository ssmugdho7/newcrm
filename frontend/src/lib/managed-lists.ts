import type { Permission } from "./crm";

/** One name in a list the company keeps itself. `value` is what a form sends when it is chosen. */
export type ListEntry = { id: number; value: string; name: string };
export type ListName = "lead-statuses" | "lead-sources" | "customer-groups" | "expense-categories" | "contract-types" | "project-statuses" | "price-groups" | "article-groups" | "departments" | "services";

type ManagedList = {
  /** Who may change it. */
  may: Permission | "admin";
  /** Its own page: the order, the colours and removing. */
  page: string;
  max: number;
  title: string;
  /** What the "+" says to screen readers and on hover. */
  label: string;
  /** Over the box for a new one. */
  heading: string;
  /** A new one gets a colour. */
  coloured?: boolean;
  /** A new one says which phase of a project it stands for. */
  phased?: boolean;
  /** Its usual names have Spanish. */
  translated?: boolean;
};

type Row = { id?: number; key?: string; name: string };
/** What a form sends for a row: leads and expenses hold the short word of a status or category, everything else its number. */
export const listValue = ({ id, key }: Row) => key ?? String(id);
/** The rows of a list as the choices of a field. */
export const listChoices = (rows: Row[], say: (name: string) => string = (name) => name) => rows.map((row) => ({ value: listValue(row), label: say(row.name) }));

/** The lists behind the "+" beside a field, where a name can be added or changed without leaving the form. */
export const managedLists: Record<ListName, ManagedList> = {
  "lead-statuses": { may: "admin", page: "/admin/lead-settings", max: 80, title: "Lead statuses", label: "Add or rename statuses", heading: "New status", coloured: true },
  "lead-sources": { may: "admin", page: "/admin/lead-settings", max: 80, title: "Lead sources", label: "Add or rename sources", heading: "New source" },
  "customer-groups": { may: "customers.manage", page: "/admin/customers/groups", max: 100, title: "Customer groups", label: "Add or rename groups", heading: "New group" },
  "expense-categories": { may: "admin", page: "/admin/expense-categories", max: 80, title: "Expense categories", label: "Add or rename categories", heading: "New category", translated: true },
  "contract-types": { may: "sales.manage", page: "/admin/contracts/types", max: 100, title: "Contract types", label: "Add or rename contract types", heading: "New contract type" },
  "project-statuses": { may: "admin", page: "/admin/project-statuses", max: 80, title: "Project statuses", label: "Add or rename statuses", heading: "New status", coloured: true, phased: true, translated: true },
  "price-groups": { may: "sales.manage", page: "/admin/sales/items", max: 120, title: "Price list groups", label: "Add or rename groups", heading: "New group" },
  "article-groups": { may: "knowledge_base.manage", page: "/admin/knowledge-base/groups", max: 150, title: "Knowledge base groups", label: "Add or rename groups", heading: "New group" },
  departments: { may: "admin", page: "/admin/support/departments", max: 80, title: "Support departments", label: "Add or rename departments", heading: "New department" },
  services: { may: "admin", page: "/admin/support/departments", max: 80, title: "Support services", label: "Add or rename services", heading: "New service" },
};
