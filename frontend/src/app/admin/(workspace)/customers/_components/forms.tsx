"use client";

import { localeNames, type Locale } from "@/lib/i18n";
import { useActionState, useId, useState, type ReactNode } from "react";
import Link from "@/platform/link";
import { listError } from "@/components/people-picker";
import { Button, buttonClass, Panel } from "@/components/ui";
import { convertLead, saveAccount, saveContact, type CustomerFormState } from "./actions";
import { portalPermissions } from "@/lib/crm";
import { customerKinds } from "@/lib/customer-list";
import { GroupsField } from "@/components/customers/groups-field";
import type { Account, Contact, Conversion } from "./types";
import styles from "./workspace.module.css";
import { useT } from "@/components/i18n-provider";

function TextField({ name, label, initial = "", error, required, type = "text", max, multiline, min }: {
  name: string; label: string; initial?: string; error?: string; required?: boolean;
  type?: "text" | "tel" | "email" | "password"; max: number; multiline?: boolean; min?: number;
}) {
  const t = useT();
  const [value, setValue] = useState(initial);
  const id = useId();
  const input = { id, name, required, maxLength: max, value, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined };
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {multiline ? <textarea {...input} rows={3} onChange={(event) => setValue(event.target.value)} />
      : <input {...input} type={type} minLength={min} autoComplete={type === "password" ? "new-password" : undefined}
        onChange={(event) => setValue(event.target.value)} />}
    {error && <small id={`${id}-error`} className="field-error">{t(error)}</small>}
  </div>;
}

type Group = { id: number; name: string };

function AccountFields({ account, groups, state }: { account?: Partial<Account>; groups: Group[]; state: CustomerFormState }) {
  const t = useT();
  return <>
    <TextField name="name" label={t("Customer name")} max={200} required initial={account?.name} error={state.fields?.name?.[0]} />
    <TextField name="phone" label={t("Main phone")} type="tel" max={50} initial={account?.phone ?? ""} error={state.fields?.phone?.[0]} />
    <TextField name="website" label={t("Website")} max={255} initial={account?.website ?? ""} error={state.fields?.website?.[0]} />
    <label className="field">{t("Home or business")}<select name="kind" defaultValue={account?.kind ?? ""}><option value="">{t("Not set")}</option>{Object.entries(customerKinds).map(([kind, label]) => <option key={kind} value={kind}>{t(label)}</option>)}</select></label>
    <GroupsField groups={groups} current={account?.groups} error={listError(state.fields, "group_ids")} />
    <TextField name="billing_address" label={t("Billing address")} max={1000} multiline initial={account?.billing_address ?? ""} error={state.fields?.billing_address?.[0]} />
    <TextField name="service_address" label={t("Service address")} max={1000} multiline initial={account?.service_address ?? ""} error={state.fields?.service_address?.[0]} />
  </>;
}

function ContactFields({ contact, state, prefix = "", editing = false, primary }: {
  contact?: Partial<Contact>; primary?: boolean; state: CustomerFormState; prefix?: string; editing?: boolean;
}) {
  const t = useT();
  const [enabled, setEnabled] = useState(contact?.portal_enabled ?? true);
  const [invite, setInvite] = useState(false);
  // New contacts start with every right, as in the legacy CRM. Files and visits stay account-wide.
  const granted: readonly string[] = contact?.portal_permissions ?? Object.keys(portalPermissions);
  const fieldError = (key: string) => state.fields?.[prefix + key]?.[0];
  return <>
    <TextField name={prefix + "name"} label={t("Contact name")} max={200} required initial={contact?.name} error={fieldError("name")} />
    <TextField name={prefix + "email"} label={t("Email address")} type="email" max={254} required initial={contact?.email ?? undefined} error={fieldError("email")} />
    <TextField name={prefix + "phone"} label={t("Contact phone")} type="tel" max={50} initial={contact?.phone ?? ""} error={fieldError("phone")} />
    <TextField name={prefix + "title"} label={t("Job title")} max={100} initial={contact?.title ?? ""} error={fieldError("title")} />
    {/* The contact made with a converted lead is the only one, so it is the primary one anyway. */}
    {!prefix && <><input type="hidden" name="has_primary" value="1" />
      <label className={styles.check}><input type="checkbox" name="primary" defaultChecked={primary} /> {t("Primary contact: shown on the customers list and called first")}</label></>}
    <label className="field">{t("Portal language")}<select name={prefix + "locale"} defaultValue={contact?.locale ?? "en"}>
      {(Object.keys(localeNames) as Locale[]).map((key) => <option key={key} value={key} lang={key}>{t(localeNames[key])}</option>)}
    </select><small className="field-hint">{t("The customer portal shows in this language. The contact can change it on their profile.")}</small>{fieldError("locale") && <small className="field-error">{t(fieldError("locale"))}</small>}</label>
    <label className={styles.check}><input type="checkbox" name={prefix + "portal_enabled"} checked={enabled}
      onChange={(event) => setEnabled(event.target.checked)} /> {t("Allow customer portal access")}</label>
    {!editing && enabled && <label className={styles.check}><input type="checkbox" name={prefix + "send_invite"} checked={invite} onChange={(event) => setInvite(event.target.checked)} /> {t("Email a link so they choose their own password")}</label>}
    {!invite && (enabled || editing) && <TextField name={prefix + "password"} label={editing ? t("New password (optional)") : t("Password")}
      type="password" max={72} min={12} required={!editing} error={fieldError("password")} />}
    {fieldError("portal_enabled") && <small className="field-error">{t(fieldError("portal_enabled"))}</small>}
    <fieldset className="permission-grid">
      <legend>{t("What this contact can see in the portal")}</legend>
      {Object.entries(portalPermissions).map(([key, item]) => <label key={key} className="permission-option">
        <input type="checkbox" name={prefix + "portal_permissions"} value={key} defaultChecked={granted.includes(key)} />
        <span><strong>{t(item.label)}</strong><small>{t(item.description)}</small></span>
      </label>)}
    </fieldset>
    {fieldError("portal_permissions") && <small className="field-error">{t(fieldError("portal_permissions"))}</small>}
    <p className={styles.hint}>{t("Use at least 12 characters. The CRM does not email the password. Turning off portal access signs the contact out. Shared files and visits are visible to every contact on the account.")}</p>
  </>;
}

function FormShell({ action, pending, state, cancel, button, children }: {
  action: (form: FormData) => void; pending: boolean; state: CustomerFormState;
  cancel: string; button: string; children: ReactNode;
}) {
  const t = useT();
  return <Panel className={styles.editor}>
    <form action={action} className="form-stack" aria-busy={pending}>
      {children}
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions">
        <Link href={cancel} className={buttonClass()}>{t("Cancel")}</Link>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? t("Saving…") : button}</Button>
      </div>
    </form>
  </Panel>;
}

export function AccountForm({ account, groups }: { account?: Account; /** Every group there is. */ groups: Group[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAccount.bind(null, account?.id ?? null), {});
  return <FormShell action={action} pending={pending} state={state} cancel={account ? `/admin/customers/${account.id}` : "/admin/customers"} button={account ? t("Save customer") : t("Create customer")}>
    <AccountFields account={account} groups={groups} state={state} />
  </FormShell>;
}

export function ContactForm({ customerId, contact, primary }: { customerId: number; contact?: Contact; /** The one to call first. */ primary: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveContact.bind(null, customerId, contact?.id ?? null), {});
  return <FormShell action={action} pending={pending} state={state} cancel={`/admin/customers/${customerId}?tab=contacts`} button={contact ? t("Save contact") : t("Add contact")}>
    <ContactFields contact={contact} state={state} editing={Boolean(contact)} primary={primary} />
  </FormShell>;
}

export function ConversionForm({ lead, groups }: { lead: Conversion; groups: Group[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(convertLead.bind(null, lead.id), {});
  const [createContact, setCreateContact] = useState(false);
  // A field of the contact needs a contact.
  const targets = lead.targets.filter(({ record_type }) => createContact || record_type === "customer");
  return <FormShell action={action} pending={pending} state={state} cancel={`/admin/leads/${lead.id}`} button={t("Convert lead")}>
    <AccountFields account={{ name: lead.company ?? lead.name, phone: lead.phone, website: lead.website, billing_address: lead.address, service_address: lead.address }} groups={groups} state={state} />
    <label className={styles.check}><input type="checkbox" name="create_contact" checked={createContact}
      onChange={(event) => setCreateContact(event.target.checked)} /> {t("Add a customer contact now")}</label>
    {createContact && <ContactFields contact={{ name: lead.name, email: lead.email ?? "", phone: lead.phone, title: lead.title }} state={state} prefix="contact." />}
    {lead.notes > 0 && <label className={styles.check}><input type="checkbox" name="copy_notes" defaultChecked /> {lead.notes === 1 ? t("Copy the lead's note to the customer") : t("Copy the lead's {count} notes to the customer", { count: lead.notes })}</label>}
    {lead.fields.length > 0 && targets.length > 0 && <fieldset className="copy-fields"><legend>{t("Copy the lead's own fields")}</legend>
      <p className="field-hint">{t("Choose where each one goes. A field with the same name is chosen already.")}</p>
      <div className="form-grid">{lead.fields.map((field) => <label key={field.id} className="field">{field.name}<span className="field-hint">{field.value}</span>
        <select name={`copy_${field.id}`} defaultValue={targets.find(({ name }) => name.trim().toLowerCase() === field.name.trim().toLowerCase())?.id ?? ""}><option value="">{t("Don't copy")}</option>
          {targets.map((target) => <option key={target.id} value={target.id}>{target.record_type === "contact" ? t("Contact: {name}", { name: target.name }) : t("Customer: {name}", { name: target.name })}</option>)}</select></label>)}</div></fieldset>}
    <p className="field-hint">{t("The lead's files and tasks move along on their own.")}</p>
  </FormShell>;
}
