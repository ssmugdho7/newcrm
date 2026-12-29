import { Later } from "@/platform/later";
import Link from "@/platform/link";
import { notFound, redirect } from "@/platform/navigation";
import { Eye, FileText, Lock, Mail, Pencil, UserRound } from "lucide-react";
import { AgreementActions } from "./agreement-actions-bar";
import { AgreementComments } from "./agreement-comments";
import { AgreementForm, type AgreementTab } from "./agreement-form";
import { AgreementBody, AgreementExhibits, AgreementLogo } from "./agreement-view";
import { ContractInvoices, Milestones } from "./contract-work";
import { Renewals } from "./renewals";
import { SignForm } from "./sign-form";
import { AgreementStatusPill } from "./status-pill";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { RecordFiles } from "@/components/record-files";
import { openTasks, RecordTasks, type RecordTask } from "@/components/record-tasks";
import { RecordTags } from "@/components/tags/record-tags";
import { CustomerViews } from "@/components/views/customer-views";
import { buttonClass, Panel } from "@/components/ui";
import { addAgreementComment, previewAnswer, type Party } from "@/lib/agreement-actions";
import { agreementBase, agreementKinds, type Agreement, type AgreementComment, type AgreementKind, type AgreementOptions, type AgreementRenewal, type ContractDocuments, type Milestone, type NamedRef } from "@/lib/agreements";
import { ApiError, crmApi, early, getT, requirePermission } from "@/lib/api";
import { can, formatDate, type StaffMember, type User } from "@/lib/crm";
import type { CustomFieldValue } from "@/lib/custom-fields";
import type { RecordNote, Reminder } from "@/lib/follow-up";
import { todayInNewYork, type SalesSettings } from "@/lib/sales";
import { requestTime } from "@/lib/work";

const noOptions: AgreementOptions = { types: [], projects: [], contacts: [] };
const isId = (value: unknown): value is string => typeof value === "string" && /^\d{1,15}$/.test(value);
const orMissing = (error: unknown): never => {
  if (error instanceof ApiError && (error.status === 404 || error.status === 403)) notFound();
  throw error;
};

/** An empty form, straight away. ?customer=, ?lead= and ?project= fill in where it was opened from. */
export async function NewAgreementPage({ kind, searchParams }: { kind: AgreementKind; searchParams: Promise<{ customer?: string; lead?: string; project?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { customer, lead, project } = await searchParams;
  early(`/contracts/options?${new URLSearchParams({ kind, ...(isId(customer) ? { customer: String(Number(customer)) } : kind === "proposal" && isId(lead) ? { lead: String(Number(lead)) } : {}) })}`, `/custom-field-values?record_type=${kind}`, "/public/appearance", kind === "proposal" && "/sales/settings");
  const load = (path: string) => crmApi<{ data: NamedRef }>(path).then((result) => result.data).catch(orMissing);
  const party: Party | null = isId(customer) ? { type: "customer", ...pick(await load(`/customers/${customer}`)) }
    : kind === "proposal" && isId(lead) ? { type: "lead", ...pick(await load(`/leads/${lead}`)) } : null;
  const [options, fields, taxes] = await Promise.all([
    crmApi<{ data: AgreementOptions }>(`/contracts/options?${new URLSearchParams({ kind, ...(party ? { [party.type]: String(party.id) } : {}) })}`).then((result) => result.data),
    crmApi<{ data: CustomFieldValue[] }>(`/custom-field-values?record_type=${kind}`).then((result) => result.data),
    taxRates(kind),
  ]);
  const contract = kind === "contract";
  return <>
    <Link href={agreementBase[kind]} className="back-link">{contract ? t("Back to contracts") : t("Back to proposals")}</Link>
    <div className="page-heading"><div><h1>{contract ? t("New contract") : t("New proposal")}</h1><p>{t("Fill in the details, then insert a template or write the text. The details appear in the text as you type.")}</p></div></div>
    <AgreementForm kind={kind} party={party} project={isId(project) && options.projects.some(({ id }) => id === Number(project)) ? Number(project) : null} options={options} fields={fields} taxes={taxes} editable today={todayInNewYork()} letterhead={<AgreementLogo />} />
  </>;
}
/** The text, attachments and signing form exactly as the customer gets them, before anything is sent. Nothing here signs or saves. */
export async function AgreementPreviewPage({ kind, params }: { kind: AgreementKind; params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("sales.view");
  const { id } = await params;
  if (!isId(id)) notFound();
  const { data } = await crmApi<{ data: Agreement }>(`/agreements/${id}/preview`).catch(orMissing);
  if (data.kind !== kind) redirect(`${agreementBase[data.kind]}/${data.id}/preview`);
  const contract = kind === "contract", back = `${agreementBase[kind]}/${data.id}`;
  return <div className="agreement-preview">
    <Link href={back} className="back-link no-print">{contract ? t("Back to the contract") : t("Back to the proposal")}</Link>
    <div className="notice info no-print preview-notice"><Eye size={18} aria-hidden="true" /><p>{data.status === "draft" ? t("This is what the customer will see. It hasn't been sent.") : t("This is what the customer sees.")}</p>
      <span className="heading-actions"><Link className={buttonClass({ size: "compact" })} href={`${back}?tab=content`}><Pencil size={14} aria-hidden="true" />{t("Edit")}</Link><a className={buttonClass({ size: "compact" })} href={`/agreement-pdf/staff/${data.id}?view=1`} target="_blank" rel="noopener noreferrer"><FileText size={14} aria-hidden="true" />{t("View PDF")}</a></span></div>
    <div className="page-heading sales-heading"><div><p className="eyebrow">{t(agreementKinds[kind])} {data.number}</p><h1>{data.title}</h1>{(data.customer ?? data.lead) && <p>{t("For {name}", { name: (data.customer ?? data.lead)!.name })}</p>}</div></div>
    {data.content?.trim() ? <AgreementBody agreement={data} /> : <p className="notice warning">{t("There is no text yet.")}</p>}
    <AgreementExhibits agreement={data} base={`/record-file/agreement/${data.id}`} />
    {(data.status === "draft" || data.status === "sent") && <div className="no-print" inert><SignForm kind={kind} askInitials={data.asks_initials} askEmail action={previewAnswer} /></div>}
  </div>;
}

/** The tax rates for a proposal's lines. */
const taxRates = async (kind: AgreementKind) => kind === "proposal" ? (await crmApi<{ data: SalesSettings }>("/sales/settings")).data.taxes : [];
const pick = ({ id, name }: NamedRef) => ({ id, name });

/** One contract or proposal: its form with everything about it in tabs. */
export async function AgreementDetailPage({ kind, params, searchParams }: { kind: AgreementKind; params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const { id } = await params;
  const { tab } = await searchParams;
  if (!isId(id)) notFound();
  const contract = kind === "contract", about = `subject_type=agreement&subject_id=${Number(id)}`, record = `record_type=${kind}&record_id=${Number(id)}`;
  early(`/agreements/${id}`, `/record-tags/record?${record}`, `/custom-field-values?${record}`, `/agreements/${Number(id)}/comments`, `/records/agreement/${Number(id)}/files`, `/agreements/${Number(id)}/tasks`, `/record-notes?${about}`, `/reminders?${about}`, "/staff", "/record-tags?record_type=agreements");
  const { data } = await crmApi<{ data: Agreement }>(`/agreements/${id}`).catch(orMissing);
  if (data.kind !== kind) redirect(`${agreementBase[data.kind]}/${data.id}`);
  return <>
    <Link href={agreementBase[kind]} className="back-link no-print">{contract ? t("Back to contracts") : t("Back to proposals")}</Link>
    <div className="page-heading contract-heading">
      <div><p className="eyebrow">{contract ? t("Contract") : t("Proposal")} {data.number}</p><h1>{data.title}</h1>
        <p className="contract-meta"><AgreementStatusPill agreement={data} />{data.hidden_from_customer && <span className="pill pill-closed">{t("Hidden from the customer")}</span>}
          {data.customer ? <Link href={`/admin/customers/${data.customer.id}`}>{data.customer.name}</Link> : data.lead && <span><Link href={`/admin/leads/${data.lead.id}`}>{data.lead.name}</Link> {t("(lead)")}</span>}
          {data.project && <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link>}
          {data.restricted && <span className="pill pill-closed"><Lock size={12} aria-hidden="true" /> {t("Only assigned staff")}</span>}
          {data.assignees && data.assignees.length > 0 && <span><UserRound size={14} aria-hidden="true" /> <span className="visually-hidden">{t("Assigned to")} </span>{data.assignees.map(({ name }) => name).join(", ")}</span>}
          {data.document && <Link href={`/admin/sales/${data.document.id}`}>{data.document.kind === "estimate" ? t("Estimate {number}", { number: data.document.number }) : t("Invoice {number}", { number: data.document.number })}</Link>}</p></div>
      <Later waiting={<div className="contract-actions no-print"><i className="waiting-chip" /><i className="waiting-chip" /></div>}><Actions agreement={data} viewer={user} /></Later>
    </div>
    <Later rows={9}><AgreementWork agreement={data} viewer={user} tab={tab} /></Later>
    <Later rows={1}><RecordTags type={kind} id={data.id} /></Later>
  </>;
}

/** What can be chosen in it. Somebody who may only read it sees what is chosen. */
const optionsFor = (data: Agreement, viewer: User): Promise<AgreementOptions> | AgreementOptions => can(viewer, "sales.manage")
  ? crmApi<{ data: AgreementOptions }>(`/contracts/options?${new URLSearchParams({ kind: data.kind, ...(data.customer ? { customer: String(data.customer.id) } : data.lead ? { lead: String(data.lead.id) } : {}) })}`).then((result) => result.data)
  : { ...noOptions, types: data.type ? [data.type] : [], projects: data.project ? [data.project] : [] };
/** The names in the text that get a value when it is sent. */
const missingFrom = (data: Agreement, viewer: User) => can(viewer, "sales.manage") && data.editable
  ? crmApi<{ data: { label: string; value: string }[]; meta: { unknown: string[]; outdated: boolean } }>(`/agreements/${data.id}/fields`) : null;

async function Actions({ agreement: data, viewer: user }: { agreement: Agreement; viewer: User }) {
  const t = await getT();
  const [options, used] = await Promise.all([optionsFor(data, user), missingFrom(data, user)]);
  return <AgreementActions agreement={data} contacts={options.contacts} editable={can(user, "sales.manage")} admin={user.role === "admin"} canMakeProject={can(user, "projects.manage")} gaps={[...(used?.data ?? []).filter(({ value }) => !value).map(({ label }) => t(label)), ...(used?.meta.unknown ?? []).map((name) => `{${name}}`)]} />;
}

/** The form with everything about it in tabs. */
async function AgreementWork({ agreement: data, viewer: user, tab }: { agreement: Agreement; viewer: User; tab?: string }) {
  const t = await getT();
  const { kind } = data;
  const editable = can(user, "sales.manage"), contract = kind === "contract", about = `subject_type=agreement&subject_id=${data.id}`;
  const [options, fields, comments, files, renewals, tasks, notes, reminders, staff, used, milestones, documents, taxes] = await Promise.all([
    optionsFor(data, user),
    crmApi<{ data: CustomFieldValue[] }>(`/custom-field-values?record_type=${kind}&record_id=${data.id}`).then((result) => result.data),
    crmApi<{ data: AgreementComment[] }>(`/agreements/${data.id}/comments`).then((result) => result.data),
    crmApi<{ data: unknown[] }>(`/records/agreement/${data.id}/files`).then((result) => result.data.length),
    contract ? crmApi<{ data: AgreementRenewal[] }>(`/agreements/${data.id}/renewals`).then((result) => result.data) : [],
    crmApi<{ data: RecordTask[] }>(`/agreements/${data.id}/tasks`).then((result) => result.data),
    crmApi<{ data: RecordNote[] }>(`/record-notes?${about}`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?${about}`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    missingFrom(data, user),
    contract ? crmApi<{ data: Milestone[] }>(`/agreements/${data.id}/milestones`).then((result) => result.data) : [],
    contract ? crmApi<ContractDocuments>(`/agreements/${data.id}/documents`) : null,
    editable && data.editable ? taxRates(kind) : [],
  ]);
  const now = requestTime();
  const party: Party | null = data.customer ? { type: "customer", ...data.customer } : data.lead ? { type: "lead", ...data.lead } : null;
  const signed = data.status === "accepted";
  const tabs: AgreementTab[] = [
    ...(contract ? [{ id: "milestones", label: t("Milestones"), count: milestones.filter(({ completed_at }) => !completed_at).length, content: <Milestones agreement={data} milestones={milestones} editable={editable} today={todayInNewYork()} /> }] : []),
    ...(documents ? [{ id: "invoices", label: t("Invoices"), count: documents.data.length, content: <ContractInvoices agreement={data} documents={documents} editable={editable} /> }] : []),
    { id: "attachments", label: t("Attachments"), count: files, content: <RecordFiles type="agreement" id={data.id} shareable={Boolean(data.customer)} editable={editable} /> },
    { id: "comments", label: t("Comments"), count: comments.length, content: <AgreementComments comments={comments} audience="staff" action={editable ? addAgreementComment.bind(null, data.id) : undefined} removableFrom={editable ? data.id : undefined} /> },
    ...(contract ? [{ id: "renewals", label: t("Renewal history"), count: renewals.length, content: <Renewals key={data.revision} agreement={data} renewals={renewals} editable={editable} today={todayInNewYork()} /> }] : []),
    { id: "tasks", label: t("Tasks"), count: openTasks(tasks), content: <RecordTasks tasks={tasks} newHref={`/admin/tasks/new?agreement=${data.id}`} /> },
    { id: "notes", label: t("Notes"), count: notes.length, content: <NotesPanel subject={{ type: "agreement", id: data.id }} notes={notes} now={now} /> },
    { id: "reminders", label: t("Reminders"), count: reminders.filter(({ done }) => !done).length, content: <RemindersPanel subject={{ type: "agreement", id: data.id }} reminders={reminders} staff={staff} viewerId={user.id} now={now} /> },
    { id: "activity", label: t("Emails and views"), content: <Panel className="work-panel contract-activity"><header className="work-heading"><Mail size={17} aria-hidden="true" /><h2>{t("Emails and views")}</h2></header>
      <dl>{data.created_by && <div><dt>{t("Written by")}</dt><dd>{data.created_by}</dd></div>}
        <div><dt>{t("Ready to sign since")}</dt><dd>{data.sent_at ? formatDate(data.sent_at, t.locale) : t("Not yet")}</dd></div>
        <div><dt>{t("Last emailed")}</dt><dd>{data.last_emailed_at ? formatDate(data.last_emailed_at, t.locale) : t("Never")}</dd></div></dl>
      {data.status !== "draft" && <Later rows={2}><CustomerViews type={kind} id={data.id} /></Later>}</Panel> },
  ];
  return <AgreementForm kind={kind} agreement={data} party={party} options={options} fields={fields} taxes={taxes} editable={editable} today={todayInNewYork()} tabs={tabs} startTab={tab}
      letterhead={<AgreementLogo />} signedText={<AgreementBody agreement={data} />}
      notice={signed ? <p className="notice info no-print"><Lock size={16} aria-hidden="true" /> {contract ? t("This contract is signed, so not everything can be edited until the signature is removed.") : t("This proposal is signed, so not everything can be edited until the signature is removed.")}</p> : used?.meta.outdated ? <p className="notice warning no-print">{t("The customer's details changed after this was sent. Save it to show them the new ones.")}</p> : null} />;
}
