type Id = { id: number };
/** The record whose rows are shown: a customer, one of its projects, or a lead. */
export type RowsOf = { customer: Id; project?: Id; lead?: undefined } | { lead: Id; customer?: undefined; project?: undefined };

export const only = ({ customer, project, lead }: RowsOf): Record<string, string> => lead ? { lead: String(lead.id) } : project ? { project: String(project.id) } : { customer: String(customer!.id) };
export const search = (values: Record<string, string | number>) => new URLSearchParams(Object.entries(values).map(([name, value]) => [name, String(value)]));

const documents = (kind: string) => (of: RowsOf, page: number) => `/sales/documents?${search({ kind, ...only(of), page, per_page: 25 })}`;
const agreements = (kind: string) => (of: RowsOf, page: number) => `/agreements?${search({ kind, ...only(of), page, per_page: 25 })}`;

/** What each tab of a record reads. The page asks for the open one at the same moment as for the record itself. */
const tabs = {
  invoices: documents("invoice"), estimates: documents("estimate"), credit_notes: documents("credit_note"),
  proposals: agreements("proposal"), contracts: agreements("contract"),
  contacts: (of) => `/contacts?${search({ ...only(of), per_page: 500 })}`,
  payments: (of, page) => `/sales/payments?${search({ ...only(of), page, per_page: 25 })}`,
  expenses: (of, page) => `/expenses?${search({ ...only(of), page })}`,
  projects: (of, page) => `/projects?${search({ ...only(of), page })}`,
  tasks: (of, page) => `/tasks?${search({ ...only(of), page })}`,
  tickets: (of, page) => `/support/tickets?${search({ ...only(of), page })}`,
  files: (of, page) => `/files?customer_account_id=${of.customer?.id}&page=${page}`,
  appointments: (of) => `/appointments?${search(only(of))}`,
} satisfies Record<string, (of: RowsOf, page: number) => string>;

export type RowsTab = keyof typeof tabs;
export const rowsOf = (tab: RowsTab, of: RowsOf, page = 1) => (tabs[tab] as (of: RowsOf, page: number) => string)(of, page);
/** The same for whatever tab is open; nothing for a tab that has no list. */
export const rowsAhead = (tab: string, of: RowsOf, page = 1) => Object.hasOwn(tabs, tab) ? rowsOf(tab as RowsTab, of, page) : null;
