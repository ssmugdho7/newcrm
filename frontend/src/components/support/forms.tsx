"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { createTicket, sendTicketReply, updateTicket } from "@/lib/support-actions";
import { useUploadTypes } from "@/components/upload-types-context";
import { attachmentLimits, ticketPriorities, ticketStatuses, type DepartmentOption, type SupportContact, type Ticket, type TicketActionState } from "@/lib/support";
import type { Area, StaffMember } from "@/lib/crm";
import { fillMergeFields, type ReplyContext } from "@/lib/saved-replies";
import { SavedReplyPicker } from "./saved-reply-picker";
import { useT } from "@/components/i18n-provider";
import styles from "./support.module.css";

function Result({ state, saved }: { state: TicketActionState; saved?: string }) {
  const t = useT();
  if (state.message) return <p className="notice error" role="alert">{t(state.message)}</p>;
  if (state.saved && saved) return <p className="notice success" role="status">{t(saved)}</p>;
  return null;
}

function AttachmentsField({ id, disabled }: { id: string; disabled?: boolean }) {
  const { accept, hint } = useUploadTypes();
  const t = useT();
  return <label className="field">{t("Attachments (optional)")}
    <input type="file" name="attachments" multiple accept={accept} disabled={disabled} aria-describedby={id} />
    <small id={id} className="field-hint">{t("Up to {count} files, 10 MB together.", { count: attachmentLimits.files })} {hint}</small>
  </label>;
}

function PriorityField({ id, defaultValue = "normal" }: { id: string; defaultValue?: string }) {
  const t = useT();
  return <>
    <label className="field" htmlFor={id}>{t("Priority")}</label>
    <select id={id} name="priority" defaultValue={defaultValue}>
      {Object.entries(ticketPriorities).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
    </select>
  </>;
}

function DepartmentField({ id, departments, defaultValue }: { id: string; departments?: DepartmentOption[]; defaultValue?: number | null }) {
  const t = useT();
  if (!departments?.length) return null;
  return <>
    <label className="field" htmlFor={id}>{t("Department")}</label>
    <select id={id} name="support_department_id" defaultValue={defaultValue ?? ""}>
      <option value="">{t("No department")}</option>
      {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
    </select>
  </>;
}

/** Customers open their own ticket; support managers (staff) open one for a contact, for example after a phone call. */
export function NewTicketForm({ area = "customer", contacts, staff, contactId, departments }: { area?: Area; contacts?: SupportContact[]; staff?: StaffMember[]; contactId?: number; departments?: DepartmentOption[] }) {
  const [state, action, pending] = useActionState(createTicket.bind(null, area), {});
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const t = useT();
  return <form action={action} className={styles.fieldForm}>
    {area === "staff" && <div className="form-grid">
      <label className="field" htmlFor="ticket-contact">{t("Contact")}</label>
      <select id="ticket-contact" name="contact_id" required defaultValue={contactId ?? ""}>
        <option value="" disabled>{t("Choose a contact")}</option>
        {contacts?.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}{contact.account ? ` (${contact.account})` : ""}</option>)}
      </select>
      {staff && <>
        <label className="field" htmlFor="ticket-new-assignee">{t("Assigned to")}</label>
        <select id="ticket-new-assignee" name="assigned_to" defaultValue="">
          <option value="">{t("Unassigned")}</option>
          {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </>}
    </div>}
    <label className="field">{t("Subject")}<input required name="subject" maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
    <div className="form-grid"><PriorityField id="ticket-new-priority" /><DepartmentField id="ticket-new-department" departments={departments} /></div>
    <label className="field">{t("Message")}<textarea required name="message" rows={7} maxLength={10000} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
    <AttachmentsField id="ticket-new-files" disabled={pending} />
    <Result state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? t("Sending…") : t("Submit ticket")}</Button></div>
  </form>;
}

export function ReplyForm({ area, id, context }: { area: Area; id: number; context?: ReplyContext }) {
  const [message, setMessage] = useState("");
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  /** Puts a saved reply where the cursor is (or at the end), with the merge fields filled in. */
  const insert = (text: string) => {
    const filled = context ? fillMergeFields(text, context) : text;
    const field = box.current;
    const start = field && document.activeElement === field ? field.selectionStart : message.length;
    const end = field && document.activeElement === field ? field.selectionEnd : message.length;
    const before = message.slice(0, start);
    const glue = before && !before.endsWith("\n") ? "\n\n" : "";
    const next = (before + glue + filled + message.slice(end)).slice(0, 10000);
    setMessage(next);
    requestAnimationFrame(() => { field?.focus(); const caret = Math.min(next.length, (before + glue + filled).length); field?.setSelectionRange(caret, caret); });
  };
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
    <label className="field">{t("Reply")}<textarea ref={box} name="message" required rows={context ? 8 : 5} maxLength={10000}
      value={message} onChange={(event) => setMessage(event.target.value)} disabled={pending} /></label>
    {context && <div className={styles.replyTools}><SavedReplyPicker onInsert={insert} disabled={pending} />
      {/\[[^\]\n]{1,40}\]|\{[a-z_]+\}/.test(message) && <small className="field-hint" role="status">{t("Fill in the [brackets] and {fields} before sending.")}</small>}</div>}
    <AttachmentsField key={round} id={`reply-files-${id}`} disabled={pending} />
    <Result state={state} saved={t("Reply sent.")} />
    <div><Button variant="primary" disabled={pending}>{pending ? t("Sending…") : t("Send reply")}</Button></div>
  </form>;
}

export function ManageTicketForm({ ticket, staff, departments }: { ticket: Ticket; staff?: StaffMember[]; departments?: DepartmentOption[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateTicket.bind(null, ticket.id), {});
  return <form action={action} className={styles.fieldForm}>
    <div className="form-grid">
      <label className="field" htmlFor="ticket-status">{t("Status")}</label>
      <select id="ticket-status" name="status" defaultValue={ticket.status}>
        {Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
      </select>
      <PriorityField id="ticket-priority" defaultValue={ticket.priority} />
      {staff && <>
        <label className="field" htmlFor="ticket-assignee">{t("Assigned to")}</label>
        <select id="ticket-assignee" name="assigned_to" defaultValue={ticket.assigned_to ?? ""}>
          <option value="">{t("Unassigned")}</option>
          {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </>}
      {staff && <DepartmentField id="ticket-department" departments={departments} defaultValue={ticket.department?.id} />}
    </div>
    <Result state={state} saved={t("Ticket updated.")} />
    <div><Button disabled={pending}>{pending ? t("Saving…") : t("Save changes")}</Button></div>
  </form>;
}
