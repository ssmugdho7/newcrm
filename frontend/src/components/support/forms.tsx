"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { UserPlus, UserRound } from "lucide-react";
import { PartyPicker } from "@/components/agreements/party-picker";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";
import { ManagedField } from "@/components/lists/managed-field";
import { listError, PeoplePicker } from "@/components/people-picker";
import { Button } from "@/components/ui";
import { useUploadTypes } from "@/components/upload-types-context";
import { useMay } from "@/components/viewer-context";
import type { Party } from "@/lib/agreement-actions";
import type { Area, StaffMember } from "@/lib/crm";
import { listChoices, managedLists } from "@/lib/managed-lists";
import { fillMergeFields, type ReplyContext } from "@/lib/saved-replies";
import { createTicket, findContacts, sendTicketReply, ticketProjects, updateTicket } from "@/lib/support-actions";
import { attachmentLimits, ticketPriorities, ticketStatuses, type DepartmentOption, type StaffTicket, type SupportContact, type SupportService, type TicketActionState } from "@/lib/support";
import { ArticlePicker, SavedReplyPicker } from "./saved-reply-picker";
import styles from "./support.module.css";

function Result({ state, saved }: { state: TicketActionState; saved?: string }) {
  const t = useT();
  if (state.message) return <p className="notice error" role="alert">{t(state.message)}</p>;
  if (state.saved && saved) return <p className="notice success" role="status">{t(saved)}</p>;
  return null;
}

function AttachmentsField({ disabled }: { disabled?: boolean }) {
  const { accept, hint, maxBytes } = useUploadTypes();
  const t = useT();
  // Kept until the message is sent: ReplyForm starts a new field for the next one.
  return <FileField name="attachments" label={t("Attachments (optional)")} multiple accept={accept} disabled={disabled} keep
    maxFiles={attachmentLimits.files} maxBytes={maxBytes} maxTotalBytes={attachmentLimits.bytes}
    hint={<>{t("Up to {count} files, 10 MB together.", { count: attachmentLimits.files })} {hint}</>} />;
}

function PriorityField({ id, defaultValue = "normal" }: { id: string; defaultValue?: string }) {
  const t = useT();
  return <div className="field"><label htmlFor={id}>{t("Priority")}</label>
    <select id={id} name="priority" defaultValue={defaultValue}>
      {Object.entries(ticketPriorities).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
    </select></div>;
}

function DepartmentField({ id, departments, defaultValue }: { id: string; departments?: DepartmentOption[]; defaultValue?: number | null }) {
  const t = useT();
  // Without any departments only whoever can add the first one has a use for the field.
  const adds = useMay(managedLists.departments.may);
  if (!departments || (!departments.length && !adds)) return null;
  return <ManagedField list="departments" id={id} label={t("Department")} name="support_department_id" first={<option value="">{t("No department")}</option>} options={listChoices(departments)} start={String(defaultValue ?? "")} />;
}

function ServiceField({ services, defaultValue }: { services: SupportService[]; defaultValue?: number | null }) {
  const t = useT();
  const adds = useMay(managedLists.services.may);
  if (!services.length && !adds) return null;
  return <ManagedField list="services" label={t("Service")} name="support_service_id" first={<option value="">{t("Not said")}</option>} options={listChoices(services)} start={String(defaultValue ?? "")} />;
}

const CopyField = ({ value }: { value?: string }) => {
  const t = useT();
  return <label className="field">{t("Copy to (CC)")}<input name="cc" defaultValue={value} maxLength={600} autoComplete="off" placeholder="name@example.com" /><small className="field-hint">{t("These addresses get every answer by email too.")}</small></label>;
};

type Tools = { context: ReplyContext; articles: boolean };
/** The message, and for staff the legacy buttons that put a saved reply or the link of an article in it. */
function MessageField({ label, rows, value, onChange, disabled, tools }: { label: string; rows: number; value: string; onChange: (value: string) => void; disabled?: boolean; tools?: Tools }) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  /** Puts the text where the cursor is (or at the end), with the merge fields filled in. */
  const insert = (text: string) => {
    const filled = tools ? fillMergeFields(text, tools.context) : text;
    const field = box.current;
    const start = field && document.activeElement === field ? field.selectionStart : value.length;
    const end = field && document.activeElement === field ? field.selectionEnd : value.length;
    const before = value.slice(0, start);
    const glue = before && !before.endsWith("\n") ? "\n\n" : "";
    const next = (before + glue + filled + value.slice(end)).slice(0, 10000);
    onChange(next);
    requestAnimationFrame(() => { field?.focus(); const caret = Math.min(next.length, (before + glue + filled).length); field?.setSelectionRange(caret, caret); });
  };
  return <><label className="field">{label}<textarea ref={box} name="message" required rows={rows} maxLength={10000} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} /></label>
    {tools && <div className={styles.replyTools}><SavedReplyPicker onInsert={insert} disabled={disabled} />{tools.articles && <ArticlePicker onInsert={insert} disabled={disabled} />}
      {/\[[^\]\n]{1,40}\]|\{[a-z_]+\}/.test(value) && <small className="field-hint" role="status">{t("Fill in the [brackets] and {fields} before sending.")}</small>}</div>}</>;
}

/** Customers open their own ticket. */
export function NewTicketForm({ departments }: { departments?: DepartmentOption[] }) {
  const [state, action, pending] = useActionState(createTicket.bind(null, "customer"), {});
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const t = useT();
  return <form action={action} className={styles.fieldForm}>
    <label className="field">{t("Subject")}<input required name="subject" maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
    <div className="form-grid"><PriorityField id="ticket-new-priority" /><DepartmentField id="ticket-new-department" departments={departments} /></div>
    <MessageField label={t("Message")} rows={7} value={message} onChange={setMessage} />
    <AttachmentsField disabled={pending} />
    <Result state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? t("Sending…") : t("Submit ticket")}</Button></div>
  </form>;
}

const contactName = (contact: SupportContact) => contact.account && contact.account !== contact.name ? `${contact.name} (${contact.account})` : contact.name;
type NewProps = { contact?: SupportContact; /** Offered before anything is typed: the contacts of the customer the page was opened from. */ known?: SupportContact[]; project?: number; staff: StaffMember[]; departments: DepartmentOption[]; services: SupportService[]; tags: string[]; signature: string; articles: boolean };

/** Staff open one for a contact, for example after a phone call, or for somebody who isn't in the CRM. */
export function NewStaffTicketForm({ contact: start, known = [], project, staff, departments, services, tags, signature, articles }: NewProps) {
  const t = useT();
  const [state, action, pending] = useActionState(createTicket.bind(null, "staff"), {});
  const [contact, setContact] = useState<SupportContact | null>(start ?? null);
  const [guest, setGuest] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [projects, setProjects] = useState<{ id: number; name: string }[]>([]);
  // What the search box found last, so the choice brings its company along.
  const found = useRef(new Map<number, SupportContact>());
  const [find] = useState(() => async (query: string): Promise<Party[] | null> => {
    const rows = !query && known.length ? known : await findContacts(query);
    rows?.forEach((row) => found.current.set(row.id, row));
    return rows && rows.map((row) => ({ type: "customer", id: row.id, name: contactName(row) }));
  });
  const customer = guest ? undefined : contact?.customer_account_id;
  useEffect(() => {
    if (!customer) return;
    let live = true;
    ticketProjects(customer).then((rows) => { if (live) setProjects(rows); });
    return () => { live = false; };
  }, [customer]);
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <form action={action} className={styles.fieldForm} onReset={(event) => event.preventDefault()}>
    <div className={styles.who} role="group" aria-label={t("Who it is for")}>
      <Button type="button" size="compact" aria-pressed={!guest} variant={guest ? "secondary" : "primary"} onClick={() => setGuest(false)}><UserRound size={15} aria-hidden="true" />{t("A contact")}</Button>
      <Button type="button" size="compact" aria-pressed={guest} variant={guest ? "primary" : "secondary"} onClick={() => setGuest(true)}><UserPlus size={15} aria-hidden="true" />{t("Someone without a contact")}</Button></div>
    {guest ? <div className="form-grid">
      <label className="field">{t("Name")}<input name="guest_name" required maxLength={120} autoComplete="off" />{error("guest_name")}</label>
      <label className="field">{t("Email")}<input name="guest_email" type="email" required maxLength={254} autoComplete="off" /><small className="field-hint">{t("They read and answer the ticket by email.")}</small>{error("guest_email")}</label></div>
      : <PartyPicker kind="contract" words={{ label: t("Contact"), placeholder: t("Search by name, email or company…"), name: "contact_id" }} find={find} error={state.fields?.contact_id?.[0]}
        value={contact && { type: "customer", id: contact.id, name: contactName(contact) }} onChange={(party) => { setProjects([]); setContact(party ? found.current.get(party.id) ?? null : null); }} />}
    <label className="field">{t("Subject")}<input required name="subject" maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} />{error("subject")}</label>
    <div className="form-grid"><PriorityField id="ticket-new-priority" /><DepartmentField id="ticket-new-department" departments={departments} /><ServiceField services={services} />
      {customer && projects.length > 0 && <label className="field" key={customer}>{t("Project")}<select name="project_id" defaultValue={projects.some(({ id }) => id === project) ? project : ""}><option value="">{t("No project")}</option>{projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>{error("project_id")}</label>}
      <CopyField />
      <label className="field">{t("Tags (comma separated)")}<input name="tags" maxLength={400} list="ticket-tags" autoComplete="off" /><datalist id="ticket-tags">{tags.map((tag) => <option key={tag} value={tag} />)}</datalist></label></div>
    <PeoplePicker name="assignee_ids" legend={t("Assigned to")} options={staff} hint={t("Everyone chosen can work the ticket and hears about replies.")} error={listError(state.fields, "assignee_ids")} />
    <MessageField label={t("Message")} rows={8} value={message} onChange={setMessage} tools={{ context: { contact: guest ? null : contact?.name, company: contact?.account, subject, signature }, articles }} />
    <AttachmentsField disabled={pending} />
    <Result state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? t("Sending…") : t("Submit ticket")}</Button></div>
  </form>;
}

export function ReplyForm({ area, id, context, articles = false, copies = [] }: { area: Area; id: number; context?: ReplyContext; articles?: boolean; /** Who else gets the answer by email. */ copies?: string[] }) {
  const [message, setMessage] = useState("");
  const t = useT();
  const [round, setRound] = useState(0);
  const [state, action, pending] = useActionState(async (previous: TicketActionState, data: FormData) => {
    const result = await sendTicketReply(area, id, previous, data);
    if (result.saved) {
      setMessage("");
      setRound((value) => value + 1);
    }
    return result;
  }, {});
  return <form action={action} className={styles.fieldForm}>
    <MessageField label={t("Reply")} rows={context ? 8 : 5} value={message} onChange={setMessage} disabled={pending} tools={context && { context, articles }} />
    <AttachmentsField key={round} disabled={pending} />
    {copies.length > 0 && <p className="field-hint">{t("Also emailed to {list}.", { list: copies.join(", ") })}</p>}
    <Result state={state} saved={t("Reply sent.")} />
    <div className={styles.sendRow}>{context && <label className="field">{t("Then mark the ticket as")}<select name="status" key={round} defaultValue="awaiting_customer">{Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>}
      <Button variant="primary" disabled={pending}>{pending ? t("Sending…") : t("Send reply")}</Button></div>
  </form>;
}

type SettingsProps = { ticket: StaffTicket; staff?: StaffMember[]; departments?: DepartmentOption[]; services: SupportService[]; projects: { id: number; name: string }[] };
/** The legacy "Settings" tab. The department and the people are for whoever manages support. */
export function TicketSettingsForm({ ticket, staff, departments, services, projects }: SettingsProps) {
  const t = useT();
  const [state, action, pending] = useActionState(updateTicket.bind(null, ticket.id), {});
  // A project this person can't open stays chosen.
  const jobs = ticket.project && !projects.some(({ id }) => id === ticket.project!.id) ? [ticket.project, ...projects] : projects;
  return <form action={action} className={styles.fieldForm} onReset={(event) => event.preventDefault()}>
    <label className="field">{t("Subject")}<input name="subject" required maxLength={160} defaultValue={ticket.subject} /></label>
    <div className="form-grid">
      {staff && <DepartmentField id="ticket-department" departments={departments} defaultValue={ticket.department?.id} />}
      <ServiceField services={services} defaultValue={ticket.service?.id} />
      {jobs.length > 0 && <label className="field">{t("Project")}<select name="project_id" defaultValue={ticket.project?.id ?? ""}><option value="">{t("No project")}</option>{jobs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <CopyField value={ticket.cc.join(", ")} />
    </div>
    {staff && <PeoplePicker name="assignee_ids" legend={t("Assigned to")} options={staff} current={ticket.assignees} hint={t("Everyone chosen can work the ticket and hears about replies.")} error={listError(state.fields, "assignee_ids")} />}
    <Result state={state} saved={t("Ticket updated.")} />
    <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save changes")}</Button></div>
  </form>;
}
