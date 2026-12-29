import { Later } from "@/platform/later";
import Link from "@/platform/link";
import { ArrowLeft, FilePlus2, FileText, Mail, MapPin, Pencil, Phone, Plus } from "lucide-react";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { CustomerAssignments, type CustomerGroup } from "@/components/customers/assignments";
import { CustomerMenu } from "@/components/customers/customer-menu";
import { AgreementsTab, AppointmentsTab, ContactsTab, DocumentsTab, ExpensesTab, FilesTab, MapTab, PaymentsTab, ProjectsTab, StatementTab, TasksTab, TicketsTab } from "@/components/customers/customer-tabs";
import { RecordNav, type RecordTab } from "@/components/customers/record-nav";
import { CallLogPanel } from "@/components/follow-up/call-log-panel";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { PhonePanel } from "@/components/phone/phone-panel";
import { RecordTags } from "@/components/tags/record-tags";
import { buttonClass, Panel } from "@/components/ui";
import { crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, formatDate, initials, type StaffMember, type User } from "@/lib/crm";
import { customerKinds, type ContactRow, type CustomerOverview } from "@/lib/customer-list";
import type { CallLog, RecordNote, Reminder } from "@/lib/follow-up";
import { rowsAhead } from "@/lib/record-rows";
import { usd } from "@/lib/sales";
import { requestTime } from "@/lib/work";
import { AccountForm } from "../_components/forms";
import { fetchAccount, fetchGroups, pageNumber, validId } from "../_components/server";
import type { Account } from "../_components/types";
import styles from "../_components/workspace.module.css";

export const generateMetadata = translatedTitle("Customer account");
const notices: Record<string, string> = { contact: "Contact saved.", conversion: "Lead converted to customer.", account: "Customer saved." };

/** One customer, with the pages of the legacy record at the side. Only the open one is read. */
export default async function CustomerPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; edit?: string; page?: string; tab?: string; from?: string; to?: string }>;
}) {
  const t = await getT();
  const viewer = await requirePermission("customers.manage");
  const id = validId((await params).id);
  const query = await searchParams;
  const base = `/admin/customers/${id}`;
  const sales = can(viewer, "sales.view"), sell = can(viewer, "sales.manage");
  const names: [string, string][][] = [
    [["profile", t("Profile")], ["contacts", t("Contacts")], ["notes", t("Notes")], ...(sales ? [["statement", t("Statement")] as [string, string]] : [])],
    sales ? [["invoices", t("Invoices")], ["payments", t("Payments")], ["proposals", t("Proposals")], ["credit_notes", t("Credit notes")], ["estimates", t("Estimates")], ["expenses", t("Expenses")], ["contracts", t("Contracts")]] : [],
    [["projects", t("Projects")], ["tasks", t("Tasks")], ["tickets", t("Support tickets")], ...(can(viewer, "files.manage") ? [["files", t("Files")] as [string, string]] : [])],
    [["appointments", t("Appointments")], ["reminders", t("Reminders")], ["calls", t("Calls and texts")], ["map", t("Map")]],
  ];
  const open = names.flat().find(([name]) => name === query.tab)?.[0] ?? "profile";
  const about = `subject_type=customer&subject_id=${id}`, record = `record_type=customer&record_id=${id}`;
  if (query.edit === "1") early("/customer-groups");
  else early(`/customers/${id}`, `/customers/${id}/overview`, viewer.role === "admin" && `/contacts?customer=${id}&state=active&per_page=100`, rowsAhead(open, { customer: { id } }, pageNumber(query.page)),
    ...({ profile: ["/staff", "/customer-groups", `/record-tags/record?${record}`, `/custom-field-values?${record}`, "/record-tags?record_type=customer"],
      notes: [`/record-notes?${about}`], reminders: [`/reminders?${about}`, "/staff"], calls: [`/call-logs?${about}`] }[open] ?? []));
  const account = await fetchAccount(id);
  if (query.edit === "1") return <>
    <Link className="back-link" href={base}><ArrowLeft size={16} /> {t("Back to customer")}</Link>
    <div className="page-heading"><div><h1>{t("Edit customer")}</h1><p>{account.name}</p></div></div>
    <AccountForm account={account} groups={await fetchGroups()} />
  </>;

  const [{ counts, money, active_projects: projects }, visit] = await Promise.all([
    crmApi<{ data: CustomerOverview }>(`/customers/${id}/overview`).then((result) => result.data),
    viewer.role === "admin" && account.active ? crmApi<{ data: ContactRow[] }>(`/contacts?customer=${id}&state=active&per_page=100`).then(({ data }) => (data.find(({ primary }) => primary) ?? data[0])?.id ?? null) : null,
  ]);
  const groups: RecordTab[][] = names.map((group) => group.map(([name, label]) => ({ id: name, label, count: counts[name] })));
  const person = account.primary_contact, phone = account.phone ?? person?.phone;
  const shared = { customer: account, viewer, page: pageNumber(query.page) };
  const notice = query.saved && notices[query.saved];
  return <>
    <Link className="back-link no-print" href="/admin/customers"><ArrowLeft size={16} /> {t("Back to customers")}</Link>
    <header className="record-header">
      <span className="avatar record-avatar" aria-hidden="true">{initials(account.name)}</span>
      <div className="record-name"><h1>{account.name}</h1>
        <p className="pill-row">{account.kind && <span className={`pill kind-${account.kind}`}>{t(customerKinds[account.kind])}</span>}{!account.active && <span className="pill pill-closed">{t("Inactive")}</span>}{account.groups?.map((group) => <Link key={group.id} className="pill" href={`/admin/customers?group=${group.id}`}>{group.name}</Link>)}</p>
        <p className="record-reach">{person && <Link href={`${base}/contacts/${person.id}`}>{person.name}</Link>}{person?.email && <a href={`mailto:${person.email}`}><Mail size={14} aria-hidden="true" />{person.email}</a>}{phone && <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}><Phone size={14} aria-hidden="true" />{phone}</a>}
          {(account.service_address ?? account.billing_address) && <Link href={`${base}?tab=map`}><MapPin size={14} aria-hidden="true" />{(account.service_address ?? account.billing_address)!.replace(/\s*\n\s*/g, ", ")}</Link>}</p></div>
      <div className="heading-actions no-print">
        {sell && <><Link href={`/admin/sales/new?kind=invoice&customer=${id}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New invoice")}</Link>
          <Link href={`/admin/sales/new?kind=estimate&customer=${id}`} className={buttonClass()}><FilePlus2 size={16} aria-hidden="true" />{t("New estimate")}</Link></>}
        {sales && <Link href={`${base}?tab=statement`} className={buttonClass()}><FileText size={16} aria-hidden="true" />{t("Statement")}</Link>}
        <CustomerMenu customer={{ id, name: account.name, active: account.active }} visit={visit} /></div>
    </header>
    {notice && <p className="notice success" role="status">{t(notice)}</p>}
    {!account.active && <p className="notice warning">{t("This customer is inactive. Every record stays, but the contacts can't sign in to the portal.")}</p>}
    <dl className="contract-counters record-money">
      {money && <><div><dd>{usd(money.billed_cents)}</dd><dt className="ink-blue">{t("Billed")}</dt></div><div><dd>{usd(money.paid_cents)}</dd><dt className="ink-green">{t("Paid")}</dt></div><div><dd>{usd(money.balance_cents)}</dd><dt className="ink-red">{t("Balance due")}</dt></div></>}
      <div><dd>{projects}</dd><dt className="ink-gold">{t("Active projects")}</dt></div>
    </dl>
    <div className="record-shell">
      <RecordNav label={t("Customer pages")} base={base} open={open} groups={groups} />
      <div className={styles.sections}><Later key={open} rows={6}>
        {open === "profile" && <Profile account={account} />}
        {open === "contacts" && <ContactsTab {...shared} />}
        {open === "invoices" && <DocumentsTab {...shared} kind="invoice" tab="invoices" />}
        {open === "estimates" && <DocumentsTab {...shared} kind="estimate" tab="estimates" />}
        {open === "credit_notes" && <DocumentsTab {...shared} kind="credit_note" tab="credit_notes" />}
        {open === "payments" && <PaymentsTab {...shared} />}
        {open === "expenses" && <ExpensesTab {...shared} />}
        {open === "proposals" && <AgreementsTab {...shared} kind="proposal" tab="proposals" />}
        {open === "contracts" && <AgreementsTab {...shared} kind="contract" tab="contracts" />}
        {open === "projects" && <ProjectsTab {...shared} />}
        {open === "tasks" && <TasksTab {...shared} />}
        {open === "tickets" && <TicketsTab {...shared} />}
        {open === "files" && <FilesTab {...shared} />}
        {open === "appointments" && <AppointmentsTab {...shared} />}
        {open === "statement" && <StatementTab {...shared} asked={query} />}
        {open === "map" && <MapTab {...shared} />}
        {["notes", "reminders", "calls"].includes(open) && <FollowUp account={account} viewer={viewer} tab={open} />}
      </Later></div>
    </div>
  </>;
}

async function Profile({ account }: { account: Account }) {
  const t = await getT();
  const [staff, allGroups] = await Promise.all([
    crmApi<{ data: StaffMember[] }>("/staff").then((r) => r.data).catch(() => []),
    crmApi<{ data: CustomerGroup[] }>("/customer-groups").then((r) => r.data),
  ]);
  return <>
    <Panel className={styles.detail}><div className="panel-heading"><h2>{t("Account details")}</h2><Link href={`/admin/customers/${account.id}?edit=1`} className={buttonClass({ size: "compact" })}><Pencil size={15} aria-hidden="true" />{t("Edit customer")}</Link></div>
      <dl className={styles.definition}>
        <div><dt>{t("Main phone")}</dt><dd>{account.phone || "—"}</dd></div>
        <div><dt>{t("Website")}</dt><dd>{account.website ? <a href={account.website} target="_blank" rel="noopener noreferrer">{account.website.replace(/^https?:\/\//, "")}</a> : "—"}</dd></div>
        <div><dt>{t("Billing address")}</dt><dd>{account.billing_address || "—"}</dd></div>
        <div><dt>{t("Service address")}</dt><dd>{account.service_address || "—"}</dd></div>
        <div><dt>{t("Date created")}</dt><dd>{account.created_at ? formatDate(account.created_at, t.locale) : "—"}</dd></div>
        {account.source_lead_id && <div><dt>{t("Source lead")}</dt><dd><Link href={`/admin/leads/${account.source_lead_id}`}>#{account.source_lead_id}</Link></dd></div>}
      </dl>
    </Panel>
    <CustomerAssignments customer={account.id} managers={account.managers ?? []} groups={account.groups ?? []} staff={staff} allGroups={allGroups} />
    <RecordTags type="customer" id={account.id} />
    <CustomFields type="customer" id={account.id} />
  </>;
}

async function FollowUp({ account, viewer, tab }: { account: Account; viewer: User; tab: string }) {
  const id = account.id, now = requestTime(), subject = { type: "customer", id } as const, of = `subject_type=customer&subject_id=${id}`;
  if (tab === "notes") return <NotesPanel subject={subject} notes={(await crmApi<{ data: RecordNote[] }>(`/record-notes?${of}`)).data} now={now} />;
  if (tab === "calls") return <><CallLogPanel subject={subject} calls={(await crmApi<{ data: CallLog[] }>(`/call-logs?${of}`)).data} phone={account.phone ?? account.primary_contact?.phone ?? null} now={now} /><PhonePanel subject={subject} phone={account.phone ?? account.primary_contact?.phone ?? null} /></>;
  const [reminders, staff] = await Promise.all([crmApi<{ data: Reminder[] }>(`/reminders?${of}`).then((r) => r.data), crmApi<{ data: StaffMember[] }>("/staff").then((r) => r.data).catch(() => [])]);
  return <RemindersPanel subject={subject} reminders={reminders} staff={staff} viewerId={viewer.id} now={now} />;
}
