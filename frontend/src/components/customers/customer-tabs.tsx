import Link from "@/platform/link";
import type { ReactNode } from "react";
import { CalendarPlus, ExternalLink, Plus } from "lucide-react";
import { ContactButtons } from "./contact-buttons";
import { PhoneLinks } from "./customers-table";
import { StatementTools } from "./statement-tools";
import { AgreementStatusPill } from "@/components/agreements/status-pill";
import { FileTable } from "@/components/customer-files/file-table";
import { AddLinkForm, UploadFileForm } from "@/components/customer-files/forms";
import fileStyles from "@/components/customer-files/files.module.css";
import { DeliveryPagination, TaskTable } from "@/components/delivery/list";
import { ProjectStatusPill } from "@/components/projects/status-pill";
import { StatusPills } from "@/components/sales/sales-view";
import { StatementView } from "@/components/sales/statement-view";
import { buttonClass, DataTable, Panel } from "@/components/ui";
import { agreementBase, type Agreement, type AgreementKind } from "@/lib/agreements";
import { crmApi, getT } from "@/lib/api";
import { can, formatDate, portalPermissions, type Page, type User } from "@/lib/crm";
import type { ContactRow, CustomerRow } from "@/lib/customer-list";
import type { CustomerFile } from "@/lib/customer-files";
import type { DeliveryPage, Project, Task } from "@/lib/delivery";
import type { Expense } from "@/lib/finance";
import { appointmentStatuses, timeRange, longDay, dayKey, type Appointment } from "@/lib/follow-up";
import { formatDay, paymentMethodLabels, salesBase, salesPlural, todayInNewYork, usd, type SalesDocument, type SalesKind } from "@/lib/sales";
import type { PaymentRow } from "@/lib/sales-list";
import { statementRange, type Statement } from "@/lib/statements";
import { ticketPriorities, ticketStatuses, type Ticket } from "@/lib/support";

type Shared = { customer: CustomerRow; viewer: User; page: number };
/** Tabs that the page of one project or lead has too: the same rows, only for that record. */
type Named = { id: number; name: string };
type Of = { customer: Named; project?: Named; lead?: undefined } | { lead: Named; customer?: undefined; project?: undefined };
type Linked = Of & { viewer: User; page: number };
type Billed = { customer: Named; project?: Named; viewer: User; page: number };
const only = ({ customer, project, lead }: Of): Record<string, string> => lead ? { lead: String(lead.id) } : project ? { project: String(project.id) } : { customer: String(customer!.id) };
const filled = (of: Of): Record<string, string> => ({ ...(of.customer ? { customer: String(of.customer.id) } : {}), ...only(of) });
const home = ({ customer, project, lead }: Of) => lead ? `/admin/leads/${lead.id}` : project ? `/admin/projects/${project.id}` : `/admin/customers/${customer!.id}`;
const search = (values: Record<string, string | number>) => new URLSearchParams(Object.entries(values).map(([name, value]) => [name, String(value)]));
const dash = <span className="muted">—</span>;

/** One tab: what it is, the button for the next one, the rows and a way to the full list. */
function Shelf({ title, actions, children, more }: { title: string; actions?: ReactNode; children: ReactNode; more?: ReactNode }) {
  return <Panel><div className="panel-heading"><h2>{title}</h2>{actions && <div className="heading-actions">{actions}</div>}</div>{children}{more && <p className="shelf-more">{more}</p>}</Panel>;
}
const Add = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className={buttonClass({ variant: "primary", size: "compact" })}><Plus size={15} aria-hidden="true" />{children}</Link>;
const Empty = ({ children }: { children: ReactNode }) => <div className="empty-state"><p>{children}</p></div>;
const Pages = ({ meta, tab, ...of }: Of & { meta: { current_page: number; last_page: number; total: number }; tab: string }) => <DeliveryPagination result={{ ...meta, data: [] }} href={home(of)} query={{ tab }} />;

export async function ContactsTab({ customer, viewer }: Shared) {
  const t = await getT();
  const { data } = await crmApi<Page<ContactRow & { portal_permissions: string[] }>>(`/contacts?customer=${customer.id}&per_page=500`);
  return <Shelf title={t("Contacts")} actions={<Add href={`/admin/customers/${customer.id}/contacts/new`}>{t("Add contact")}</Add>}>
    {data.length ? <DataTable label={t("Customer contacts")} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Contact")}</th><th scope="col">{t("Email")}</th><th scope="col">{t("Job title")}</th><th scope="col">{t("Phone")}</th><th scope="col">{t("Portal access")}</th><th scope="col">{t("Last sign-in")}</th><th scope="col"><span className="visually-hidden">{t("Actions")}</span></th></tr></thead>
      <tbody>{data.map((contact) => <tr key={contact.id}>
        <th scope="row"><Link href={`/admin/customers/${customer.id}/contacts/${contact.id}`}>{contact.name}</Link>{contact.primary && <> <span className="pill">{t("Primary")}</span></>}</th>
        <td data-label={t("Email")}>{contact.email ? <a className="contact-email" href={`mailto:${contact.email}`}>{contact.email}</a> : <span className="muted">{t("No email")} · {t("can't sign in")}</span>}</td>
        <td data-label={t("Job title")}>{contact.title ?? dash}</td><td data-label={t("Phone")}><PhoneLinks phone={contact.phone} /></td>
        <td data-label={t("Portal access")}><span className={`pill ${contact.portal_enabled && customer.active ? "pill-won" : "pill-lost"}`}>{contact.portal_enabled && customer.active ? t("Enabled") : t("Disabled")}</span>
          <small className="muted portal-rights">{contact.portal_permissions.filter((key) => key in portalPermissions).map((key) => t(portalPermissions[key as keyof typeof portalPermissions].label)).join(", ") || t("Files and visits only")}</small></td>
        <td data-label={t("Last sign-in")}>{contact.last_login_at ? formatDate(contact.last_login_at, t.locale) : <span className="muted">{t("Never")}</span>}</td>
        <td><ContactButtons customer={customer.id} contact={{ id: contact.id, name: contact.name, email: contact.email, portal_enabled: contact.portal_enabled }} open={customer.active} admin={viewer.role === "admin"} /></td>
      </tr>)}</tbody></DataTable> : <Empty>{t("No contacts yet. Add the person you call or email.")}</Empty>}
  </Shelf>;
}

export async function DocumentsTab({ customer, project, viewer, page, kind, tab }: Billed & { kind: SalesKind; tab: string }) {
  const t = await getT();
  const of = { customer, project };
  const { data, meta } = await crmApi<Page<SalesDocument>>(`/sales/documents?${new URLSearchParams({ kind, ...only(of), page: String(page), per_page: "25" })}`);
  const add = { invoice: t("New invoice"), estimate: t("New estimate"), credit_note: t("New credit note") }[kind];
  return <Shelf title={t(salesPlural[kind])} actions={can(viewer, "sales.manage") && <Add href={`/admin/sales/new?${search({ kind, ...filled(of) })}`}>{add}</Add>}
    more={meta.total > 0 && <Link href={`${salesBase[kind]}?${search(only(of))}`}>{t("Open in the full list, with filters and export")}</Link>}>
    {data.length ? <DataTable label={t(salesPlural[kind])} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Number")}</th><th scope="col">{t("Title")}</th><th scope="col" className="numeric">{t("Amount")}</th>{kind === "invoice" && <th scope="col" className="numeric">{t("Balance due")}</th>}<th scope="col">{t("Date")}</th>{!project && <th scope="col">{t("Project")}</th>}{kind !== "credit_note" && <th scope="col">{kind === "invoice" ? t("Due date") : t("Expiry date")}</th>}<th scope="col">{t("Status")}</th></tr></thead>
      <tbody>{data.map((row) => <tr key={row.id}>
        <th scope="row"><Link href={`/admin/sales/${row.id}`}>{row.number}</Link></th><td>{row.title}</td><td data-label={t("Amount")} className="numeric">{usd(row.total_cents)}</td>
        {kind === "invoice" && <td data-label={t("Balance due")} className="numeric">{row.status === "published" ? usd(row.balance_cents) : dash}</td>}
        <td data-label={t("Date")}>{row.issue_date ? formatDay(row.issue_date, undefined, t.locale) : dash}</td>{!project && <td data-label={t("Project")}>{row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash}</td>}
        {kind !== "credit_note" && <td data-label={kind === "invoice" ? t("Due date") : t("Expiry date")}>{row.due_date ? formatDay(row.due_date, undefined, t.locale) : dash}</td>}<td><StatusPills document={row} /></td>
      </tr>)}</tbody></DataTable> : <Empty>{t("Nothing here yet.")}</Empty>}
    <Pages meta={meta} {...of} tab={tab} />
  </Shelf>;
}

export async function AgreementsTab({ viewer, page, kind, tab, ...of }: Linked & { kind: AgreementKind; tab: string }) {
  const t = await getT();
  const { project, lead } = of;
  const contract = kind === "contract";
  const { data, meta } = await crmApi<Page<Agreement>>(`/agreements?${new URLSearchParams({ kind, ...only(of), page: String(page), per_page: "25" })}`);
  const title = contract ? t("Contracts") : t("Proposals"), until = contract ? t("End date") : t("Open until");
  return <Shelf title={title} actions={can(viewer, "sales.manage") && <Add href={`${agreementBase[kind]}/new?${search(filled(of))}`}>{contract ? t("New contract") : t("New proposal")}</Add>}
    more={meta.total > 0 && <Link href={`${agreementBase[kind]}?${search(only(of))}`}>{t("Open in the full list, with filters and export")}</Link>}>
    {data.length ? <DataTable label={title} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Subject")}</th><th scope="col">{t("Number")}</th>{contract && <th scope="col">{t("Contract type")}</th>}<th scope="col" className="numeric">{contract ? t("Contract value") : t("Total")}</th><th scope="col">{contract ? t("Start date") : t("Date")}</th><th scope="col">{until}</th>{!project && !lead && <th scope="col">{t("Project")}</th>}<th scope="col">{t("Status")}</th></tr></thead>
      <tbody>{data.map((row) => { const from = contract ? row.starts_on : row.proposal_date, to = contract ? row.ends_on : row.valid_until; return <tr key={row.id}>
        <th scope="row"><Link href={`${agreementBase[kind]}/${row.id}`}>{row.title}</Link></th><td data-label={t("Number")}>{row.number}</td>{contract && <td data-label={t("Contract type")}>{row.type?.name ?? dash}</td>}
        <td data-label={contract ? t("Contract value") : t("Total")} className="numeric">{usd(row.value_cents)}</td><td data-label={contract ? t("Start date") : t("Date")}>{from ? formatDay(from, undefined, t.locale) : dash}</td><td data-label={until}>{to ? formatDay(to, undefined, t.locale) : dash}</td>
        {!project && !lead && <td data-label={t("Project")}>{row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash}</td>}<td><AgreementStatusPill agreement={row} /></td></tr>; })}</tbody></DataTable> : <Empty>{t("Nothing here yet.")}</Empty>}
    <Pages meta={meta} {...of} tab={tab} />
  </Shelf>;
}

export async function PaymentsTab({ customer, page }: Shared) {
  const t = await getT();
  const { data, meta } = await crmApi<Page<PaymentRow>>(`/sales/payments?${new URLSearchParams({ customer: String(customer.id), page: String(page), per_page: "25" })}`);
  return <Shelf title={t("Payments")} more={meta.total > 0 && <Link href={`/admin/payments?customer=${customer.id}`}>{t("Open in the full list, with filters and export")}</Link>}>
    {data.length ? <DataTable label={t("Payments")} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Payment #")}</th><th scope="col">{t("Invoice")}</th><th scope="col">{t("Method")}</th><th scope="col">{t("Reference")}</th><th scope="col" className="numeric">{t("Amount")}</th><th scope="col">{t("Date")}</th><th scope="col">{t("Receipt")}</th></tr></thead>
      <tbody>{data.map((row) => <tr key={row.id}><th scope="row">{row.id}</th><td data-label={t("Invoice")}>{row.invoice ? <Link href={`/admin/sales/${row.invoice.id}#payments`}>{row.invoice.number}</Link> : dash}</td><td data-label={t("Method")}>{t(paymentMethodLabels[row.method] ?? row.method)}</td><td data-label={t("Reference")}>{row.reference ?? dash}</td>
        <td data-label={t("Amount")} className="numeric">{usd(row.amount_cents)}</td><td data-label={t("Date")}>{formatDay(row.paid_on, undefined, t.locale)}</td><td><a href={`/document-pdf/receipt/${row.id}?view=1`} target="_blank" rel="noopener noreferrer">{t("Receipt")}<span className="visually-hidden"> {t("for payment {id}", { id: row.id })}</span></a></td></tr>)}</tbody></DataTable>
      : <Empty>{t("No payments yet. They are recorded on an invoice.")}</Empty>}
    <Pages meta={meta} customer={customer} tab="payments" />
  </Shelf>;
}

export async function ExpensesTab({ customer, project, viewer, page }: Billed) {
  const t = await getT();
  const of = { customer, project };
  const { data, meta } = await crmApi<{ data: Expense[]; meta: { current_page: number; last_page: number; total: number; total_cents: number } }>(`/expenses?${search({ ...only(of), page })}`);
  return <Shelf title={t("Expenses")} actions={can(viewer, "sales.manage") && <Add href={`/admin/expenses/new?${search(filled(of))}`}>{t("Add expense")}</Add>} more={meta.total > 0 && t("Total: {amount}", { amount: usd(meta.total_cents) })}>
    {data.length ? <DataTable label={t("Expenses")} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Expense")}</th><th scope="col">{t("Category")}</th>{!project && <th scope="col">{t("Project")}</th>}<th scope="col">{t("Date")}</th><th scope="col" className="numeric">{t("Amount")}</th></tr></thead>
      <tbody>{data.map((row) => <tr key={row.id}><th scope="row"><Link href={`/admin/expenses/${row.id}`}>{row.title}</Link>{row.vendor && <small className="muted"> {row.vendor}</small>}</th><td data-label={t("Category")}>{t(row.category_name)}</td>
        {!project && <td data-label={t("Project")}>{row.project?.name ?? dash}</td>}<td data-label={t("Date")}>{formatDay(row.spent_on, undefined, t.locale)}</td><td data-label={t("Amount")} className="numeric">{usd(row.amount_cents)}</td></tr>)}</tbody></DataTable> : <Empty>{project ? t("No expenses on this project yet.") : t("No expenses for this customer yet.")}</Empty>}
    <Pages meta={meta} {...of} tab="expenses" />
  </Shelf>;
}

export async function ProjectsTab({ customer, viewer, page }: Shared) {
  const t = await getT();
  const result = await crmApi<DeliveryPage<Project>>(`/projects?customer=${customer.id}&page=${page}`);
  return <Shelf title={t("Projects")} actions={can(viewer, "projects.manage") && <Add href={`/admin/projects/new?customer=${customer.id}`}>{t("New project")}</Add>}>
    {result.data.length ? <DataTable label={t("Projects")} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Project")}</th><th scope="col">{t("Start date")}</th><th scope="col">{t("Deadline")}</th><th scope="col">{t("Members")}</th><th scope="col">{t("Tasks")}</th><th scope="col">{t("Status")}</th></tr></thead>
      <tbody>{result.data.map((row) => <tr key={row.id}><th scope="row"><Link href={`/admin/projects/${row.id}`}>{row.name}</Link></th><td data-label={t("Start date")}>{row.starts_on ? formatDay(row.starts_on.slice(0, 10), undefined, t.locale) : dash}</td>
        <td data-label={t("Deadline")}>{row.deadline_on ? formatDay(row.deadline_on, undefined, t.locale) : dash}</td>
        <td data-label={t("Members")}>{row.members?.map(({ name }) => name).join(", ") || dash}</td><td data-label={t("Tasks")}>{row.tasks_count}</td><td><ProjectStatusPill status={row.project_status} phase={row.status} /></td></tr>)}</tbody></DataTable> : <Empty>{t("No projects for this customer yet.")}</Empty>}
    <DeliveryPagination result={result} href={`/admin/customers/${customer.id}`} query={{ tab: "projects" }} />
  </Shelf>;
}

export async function TasksTab({ page, ...of }: Of & { page: number }) {
  const t = await getT();
  const result = await crmApi<DeliveryPage<Task>>(`/tasks?${search({ ...only(of), page })}`);
  return <Shelf title={t("Tasks")} actions={<Add href={`/admin/tasks/new?${search(only(of))}`}>{t("New task")}</Add>} more={of.lead ? undefined : t("Includes the tasks of this customer's projects, contracts and invoices.")}>
    <TaskTable tasks={result.data} empty={of.lead ? t("No tasks for this lead yet.") : t("No tasks for this customer yet.")} />
    <DeliveryPagination result={result} href={home(of)} query={{ tab: "tasks" }} />
  </Shelf>;
}

export async function FilesTab({ customer, page }: Shared) {
  const t = await getT();
  const files = await crmApi<Page<CustomerFile>>(`/files?customer_account_id=${customer.id}&page=${page}`);
  return <><Panel className={fileStyles.block}><h2>{t("Add a file or link")}</h2><UploadFileForm accountId={customer.id} /><AddLinkForm accountId={customer.id} /></Panel>
    <Shelf title={t("Files")}><FileTable rows={files.data} admin /><Pages meta={files.meta} customer={customer} tab="files" /></Shelf></>;
}

export async function TicketsTab({ customer, project, viewer, page }: Billed) {
  const t = await getT();
  const { data, meta } = await crmApi<Page<Ticket>>(`/support/tickets?${search({ ...only({ customer, project }), page })}`);
  return <Shelf title={t("Support tickets")} actions={can(viewer, "support.manage") && <Add href={`/admin/support/new?${search(only({ customer, project }))}`}>{t("New ticket")}</Add>}
    more={meta.total > 0 && <Link href={`/admin/support?${search(only({ customer, project }))}`}>{t("Open in the full list, with filters and export")}</Link>}>
    {data.length ? <DataTable label={t("Support tickets")} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Ticket")}</th><th scope="col">{t("Contact")}</th><th scope="col">{t("Department")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Priority")}</th><th scope="col">{t("Updated")}</th></tr></thead>
      <tbody>{data.map((row) => <tr key={row.id}><th scope="row"><Link href={`/admin/support/${row.id}`}>#{row.id} {row.subject}</Link></th><td data-label={t("Contact")}>{row.contact ?? dash}</td><td data-label={t("Department")}>{row.department?.name ?? dash}</td>
        <td><span className={`pill pill-${row.status}`}>{t(ticketStatuses[row.status])}</span></td><td><span className={`pill priority-${row.priority}`}>{t(ticketPriorities[row.priority] ?? row.priority)}</span></td><td data-label={t("Updated")}>{formatDate(row.updated_at, t.locale)}</td></tr>)}</tbody></DataTable> : <Empty>{project ? t("No support tickets about this project.") : t("No support tickets from this customer.")}</Empty>}
    <Pages meta={meta} {...(project ? { customer, project } : { customer })} tab="tickets" />
  </Shelf>;
}

export async function AppointmentsTab(of: Linked) {
  const t = await getT();
  const { data } = await crmApi<{ data: Appointment[] }>(`/appointments?${search(only(of))}`);
  return <Shelf title={t("Appointments")} actions={<Link href={`/admin/calendar/new?${search(filled(of))}`} className={buttonClass({ variant: "primary", size: "compact" })}><CalendarPlus size={15} aria-hidden="true" />{t("Book appointment")}</Link>}>
    {data.length ? <DataTable label={t("Appointments")} className="rows-on-phone">
      <thead><tr><th scope="col">{t("Appointment")}</th><th scope="col">{t("When")}</th><th scope="col">{t("Where")}</th><th scope="col">{t("Staff")}</th><th scope="col">{t("Status")}</th></tr></thead>
      <tbody>{data.map((row) => <tr key={row.id}><th scope="row"><Link href={`/admin/calendar/${row.id}`}>{row.title}</Link></th><td data-label={t("When")}>{longDay(dayKey(row.starts_at), t.locale)}, {timeRange(row.starts_at, row.ends_at, t.locale)}</td>
        <td data-label={t("Where")}>{row.location ?? dash}</td><td data-label={t("Staff")}>{row.attendees.map(({ name }) => name).join(", ") || dash}</td><td><span className="pill">{t(appointmentStatuses[row.status])}</span></td></tr>)}</tbody></DataTable> : <Empty>{of.lead ? t("No appointments with this lead yet.") : of.project ? t("No appointments for this project yet.") : t("No appointments with this customer yet.")}</Empty>}
  </Shelf>;
}

export async function StatementTab({ customer, viewer, asked }: Shared & { asked: { from?: string; to?: string } }) {
  const range = statementRange(asked, todayInNewYork());
  const canSend = can(viewer, "sales.manage");
  const [{ data }, contacts] = await Promise.all([
    crmApi<{ data: Statement }>(`/customers/${customer.id}/statement?${new URLSearchParams(range)}`),
    canSend ? crmApi<{ data: ContactRow[] }>(`/contacts?customer=${customer.id}&per_page=100`).then((result) => result.data) : [],
  ]);
  return <StatementView statement={data} action={`/admin/customers/${customer.id}`} tab="statement" documentBase="/admin/sales"
    tools={<StatementTools key={`${range.from}${range.to}`} customer={customer.id} range={range} canSend={canSend} contacts={contacts.flatMap(({ id, name, email, primary }) => email ? [{ id, name, email, usual: Boolean(primary) }] : [])} />} />;
}

/** The addresses with directions. The map itself opens in Google Maps, so no key is needed and nothing loads here. */
export async function MapTab({ customer }: Shared) {
  const t = await getT();
  const places = [{ label: t("Service address"), address: customer.service_address }, { label: t("Billing address"), address: customer.billing_address }].filter(({ address }, index, all) => address && all.findIndex((other) => other.address === address) === index);
  const link = (path: string, address: string) => `https://www.google.com/maps/${path}${encodeURIComponent(address.replace(/\s+/g, " "))}`;
  return <Shelf title={t("Map")}>{places.length ? <ul className="record-papers map-places">{places.map(({ label, address }) => <li key={label}><span><strong>{label}</strong><small>{address}</small></span>
    <a className={buttonClass({ size: "compact" })} href={link("search/?api=1&query=", address!)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" />{t("Open the map")}</a>
    <a className={buttonClass({ size: "compact" })} href={link("dir/?api=1&destination=", address!)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" />{t("Directions")}</a></li>)}</ul> : <Empty>{t("Add an address on the profile to see it on a map.")}</Empty>}</Shelf>;
}
