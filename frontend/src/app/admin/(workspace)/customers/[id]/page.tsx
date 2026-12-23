import { RecordTags } from "@/components/tags/record-tags";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { ArrowLeft, CalendarPlus, FileText, Pencil, Plus, UsersRound } from "lucide-react";
import { buttonClass, DataTable, Panel } from "@/components/ui";
import { CallLogPanel } from "@/components/follow-up/call-log-panel";
import { PhonePanel } from "@/components/phone/phone-panel";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { crmApi, getT, requirePermission, requireUser, translatedTitle } from "@/lib/api";
import { RecordAgreements, RecordDocuments } from "@/components/agreements/record-agreements";
import { can, portalPermissions, type Page, type StaffMember } from "@/lib/crm";
import type { CallLog, RecordNote, Reminder } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";
import { AccountForm } from "../_components/forms";
import { CustomerAssignments, type CustomerGroup } from "@/components/customers/assignments";
import { fetchAccount, pageNumber, validId } from "../_components/server";
import type { Contact } from "../_components/types";
import styles from "../_components/workspace.module.css";

export const generateMetadata = translatedTitle("Customer account");

export default async function CustomerPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; edit?: string; page?: string }>;
}) {
  const t = await getT();
  await requirePermission("customers.manage");
  const id = validId((await params).id);
  const query = await searchParams;
  const base = `/admin/customers/${id}`;
  const account = await fetchAccount(id);
  if (query.edit === "1") return <>
    <Link className="back-link" href={base}><ArrowLeft size={16} /> {t("Back to customer")}</Link>
    <div className="page-heading"><div><h1>{t("Edit customer")}</h1><p>{account.name}</p></div></div>
    <AccountForm account={account} />
  </>;

  const [{ data: contacts, meta }, calls, reminders, notes, staff, viewer, allGroups] = await Promise.all([
    crmApi<Page<Contact>>(`/customers/${id}/contacts?page=${pageNumber(query.page)}`),
    crmApi<{ data: CallLog[] }>(`/call-logs?subject_type=customer&subject_id=${id}`).then((r) => r.data),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=customer&subject_id=${id}`).then((r) => r.data),
    crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=customer&subject_id=${id}`).then((r) => r.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((r) => r.data).catch(() => []),
    requireUser("staff"),
    crmApi<{ data: CustomerGroup[] }>("/customer-groups").then((r) => r.data),
  ]);
  const now = requestTime();
  const notice = query.saved === "contact" ? t("Contact saved.") : query.saved === "conversion" ? t("Lead converted to customer.") : query.saved === "account" ? t("Customer saved.") : null;

  return <>
    <Link className="back-link" href="/admin/customers"><ArrowLeft size={16} /> {t("Back to customers")}</Link>
    <div className="page-heading">
      <div><p className="eyebrow">{t("Customer account")}</p><h1>{account.name}</h1></div>
      <div className="calendar-tools"><Link href={`/admin/calendar/new?customer=${id}`} className={buttonClass()}><CalendarPlus size={16} aria-hidden="true" /> {t("Book appointment")}</Link>
        {can(viewer, "sales.view") && <Link href={`${base}/statement`} className={buttonClass()}><FileText size={16} aria-hidden="true" /> {t("Statement")}</Link>}
        <Link href={`${base}?edit=1`} className={buttonClass()}><Pencil size={16} /> {t("Edit customer")}</Link></div>
    </div>
    {notice && <p className="notice success" role="status">{notice}</p>}
    <div className={styles.sections}>
      <Panel className={styles.detail}><h2>{t("Account details")}</h2>
        <dl className={styles.definition}>
          <div><dt>{t("Main phone")}</dt><dd>{account.phone || "—"}</dd></div>
          <div><dt>{t("Billing address")}</dt><dd>{account.billing_address || "—"}</dd></div>
          <div><dt>{t("Service address")}</dt><dd>{account.service_address || "—"}</dd></div>
          {account.source_lead_id && <div><dt>{t("Source lead")}</dt><dd>#{account.source_lead_id}</dd></div>}
        </dl>
      </Panel>
      <CustomerAssignments customer={id} managers={account.managers ?? []} groups={account.groups ?? []} staff={staff} allGroups={allGroups} />
      <Panel>
        <div className="panel-heading"><div><h2>{t("Contacts")}</h2><p>{t("People linked to this customer account.")}</p></div>
          <Link href={`${base}/contacts/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} /> {t("Add contact")}</Link></div>
        {contacts.length ? <DataTable label={t("Customer contacts")}>
          <thead><tr><th scope="col">{t("Contact")}</th><th scope="col">{t("Email")}</th><th scope="col">{t("Portal access")}</th><th scope="col">{t("Can see")}</th><th scope="col">{t("Action")}</th></tr></thead>
          <tbody>{contacts.map(contact => <tr key={contact.id}>
            <th scope="row">{contact.name}</th><td>{contact.email ?? <span className="muted">{t("No email")} · {t("can't sign in")}</span>}</td>
            <td><span className={`pill ${contact.portal_enabled ? "pill-won" : "pill-lost"}`}>{contact.portal_enabled ? t("Enabled") : t("Disabled")}</span></td>
            <td>{contact.portal_permissions.filter((key) => key in portalPermissions).map((key) => t(portalPermissions[key as keyof typeof portalPermissions].label)).join(", ") || t("Files and visits only")}</td>
            <td><Link className={buttonClass({ size: "compact" })} href={`${base}/contacts/${contact.id}`}>{t("Edit")} <span className="visually-hidden">{contact.name}</span></Link></td>
          </tr>)}</tbody>
        </DataTable> : <div className="empty-state"><UsersRound size={23} /><h3>{t("No contacts on this page")}</h3><p>{t("Add a contact or return to a previous page.")}</p></div>}
        {(meta.last_page > 1 || meta.current_page > 1) && <div className="table-footer"><nav className="pager" aria-label={t("Contact pages")}>
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`${base}?page=${Math.min(meta.current_page - 1, meta.last_page)}`}>{t("Previous")}</Link>}
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`${base}?page=${meta.current_page + 1}`}>{t("Next")}</Link>}
        </nav></div>}
      </Panel>
      <RecordAgreements kind="contract" of="customer" id={id} viewer={viewer} />
      <RecordAgreements kind="proposal" of="customer" id={id} viewer={viewer} />
      <RecordDocuments customer={id} name={account.name} viewer={viewer} />
      <RecordTags type="customer" id={id} />
      <CustomFields type="customer" id={id} />
      <NotesPanel subject={{ type: "customer", id }} notes={notes} now={now} />
      <div className="follow-up-pair">
        <CallLogPanel subject={{ type: "customer", id }} calls={calls} phone={account.phone} now={now} />
        <PhonePanel subject={{ type: "customer", id }} phone={account.phone} />
        <RemindersPanel subject={{ type: "customer", id }} reminders={reminders} staff={staff} viewerId={viewer.id} now={now} />
      </div>
    </div>
  </>;
}
