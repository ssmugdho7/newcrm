import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckSquare, Lock, Mail, Plus } from "lucide-react";
import { AgreementActions } from "./agreement-actions-bar";
import { AgreementComments } from "./agreement-comments";
import { AgreementForm, type AgreementTab } from "./agreement-form";
import { AgreementBody, AgreementLogo } from "./agreement-view";
import { Renewals } from "./renewals";
import { AgreementStatusPill } from "./status-pill";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { RecordFiles } from "@/components/record-files";
import { RecordTags } from "@/components/tags/record-tags";
import { CustomerViews } from "@/components/views/customer-views";
import { buttonClass, Panel } from "@/components/ui";
import { addAgreementComment, type Party } from "@/lib/agreement-actions";
import { agreementBase, type Agreement, type AgreementComment, type AgreementKind, type AgreementOptions, type AgreementRenewal, type NamedRef } from "@/lib/agreements";
import { ApiError, crmApi, getT, requirePermission } from "@/lib/api";
import { can, formatDate, type StaffMember } from "@/lib/crm";
import type { CustomFieldValue } from "@/lib/custom-fields";
import { taskStatuses, type TaskStatus } from "@/lib/delivery";
import type { RecordNote, Reminder } from "@/lib/follow-up";
import { formatDay, todayInNewYork } from "@/lib/sales";
import { requestTime } from "@/lib/work";

const noOptions: AgreementOptions = { types: [], projects: [], contacts: [] };
const isId = (value: unknown): value is string => typeof value === "string" && /^\d{1,15}$/.test(value);
const orMissing = (error: unknown): never => {
  if (error instanceof ApiError && (error.status === 404 || error.status === 403)) notFound();
  throw error;
};
type ContractTask = { id: number; name: string; status: TaskStatus; due_on: string | null; assignees: NamedRef[] };

/** An empty form, straight away. ?customer=, ?lead= and ?project= fill in where it was opened from. */
export async function NewAgreementPage({ kind, searchParams }: { kind: AgreementKind; searchParams: Promise<{ customer?: string; lead?: string; project?: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const { customer, lead, project } = await searchParams;
  const load = (path: string) => crmApi<{ data: NamedRef }>(path).then((result) => result.data).catch(orMissing);
  const party: Party | null = isId(customer) ? { type: "customer", ...pick(await load(`/customers/${customer}`)) }
    : kind === "proposal" && isId(lead) ? { type: "lead", ...pick(await load(`/leads/${lead}`)) } : null;
  const [options, fields] = await Promise.all([
    crmApi<{ data: AgreementOptions }>(`/contracts/options?${new URLSearchParams({ kind, ...(party?.type === "customer" ? { customer: String(party.id) } : {}) })}`).then((result) => result.data),
    crmApi<{ data: CustomFieldValue[] }>(`/custom-field-values?record_type=${kind}`).then((result) => result.data),
  ]);
  const contract = kind === "contract";
  return <>
    <Link href={agreementBase[kind]} className="back-link">{contract ? t("Back to contracts") : t("Back to proposals")}</Link>
    <div className="page-heading"><div><h1>{contract ? t("New contract") : t("New proposal")}</h1><p>{t("Fill in the details, then insert a template or write the text. The details appear in the text as you type.")}</p></div></div>
    <AgreementForm kind={kind} party={party} project={isId(project) && options.projects.some(({ id }) => id === Number(project)) ? Number(project) : null} options={options} fields={fields} editable today={todayInNewYork()} letterhead={<AgreementLogo />} />
  </>;
}
const pick = ({ id, name }: NamedRef) => ({ id, name });

/** One contract or proposal: its form with everything about it in tabs. */
export async function AgreementDetailPage({ kind, params, searchParams }: { kind: AgreementKind; params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const editable = can(user, "sales.manage");
  const { id } = await params;
  const { tab } = await searchParams;
  if (!isId(id)) notFound();
  const { data } = await crmApi<{ data: Agreement }>(`/agreements/${id}`).catch(orMissing);
  if (data.kind !== kind) redirect(`${agreementBase[data.kind]}/${data.id}`);
  const contract = kind === "contract";
  const about = `subject_type=agreement&subject_id=${data.id}`;
  const [options, fields, comments, files, renewals, tasks, notes, reminders, staff, used] = await Promise.all([
    editable ? crmApi<{ data: AgreementOptions }>(`/contracts/options?${new URLSearchParams({ kind, ...(data.customer ? { customer: String(data.customer.id) } : {}) })}`).then((result) => result.data)
      : { ...noOptions, types: data.type ? [data.type] : [], projects: data.project ? [data.project] : [] },
    crmApi<{ data: CustomFieldValue[] }>(`/custom-field-values?record_type=${kind}&record_id=${data.id}`).then((result) => result.data),
    crmApi<{ data: AgreementComment[] }>(`/agreements/${data.id}/comments`).then((result) => result.data),
    crmApi<{ data: unknown[] }>(`/records/agreement/${data.id}/files`).then((result) => result.data.length),
    contract ? crmApi<{ data: AgreementRenewal[] }>(`/agreements/${data.id}/renewals`).then((result) => result.data) : [],
    crmApi<{ data: ContractTask[] }>(`/agreements/${data.id}/tasks`).then((result) => result.data),
    crmApi<{ data: RecordNote[] }>(`/record-notes?${about}`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?${about}`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    editable && data.editable ? crmApi<{ data: { label: string; value: string }[]; meta: { unknown: string[]; outdated: boolean } }>(`/agreements/${data.id}/fields`) : null,
  ]);
  const now = requestTime();
  const party: Party | null = data.customer ? { type: "customer", ...data.customer } : data.lead ? { type: "lead", ...data.lead } : null;
  const signed = data.status === "accepted";
  const tabs: AgreementTab[] = [
    { id: "attachments", label: t("Attachments"), count: files, content: <RecordFiles type="agreement" id={data.id} shareable={Boolean(data.customer)} editable={editable} /> },
    { id: "comments", label: t("Comments"), count: comments.length, content: <AgreementComments comments={comments} audience="staff" action={editable ? addAgreementComment.bind(null, data.id) : undefined} removableFrom={editable ? data.id : undefined} /> },
    ...(contract ? [{ id: "renewals", label: t("Renewal history"), count: renewals.length, content: <Renewals key={data.revision} agreement={data} renewals={renewals} editable={editable} today={todayInNewYork()} /> }] : []),
    { id: "tasks", label: t("Tasks"), count: tasks.filter(({ status }) => status !== "completed").length, content: <Panel className="work-panel">
      <header className="work-heading"><CheckSquare size={17} aria-hidden="true" /><h2>{t("Tasks")}</h2><Link href={`/admin/tasks/new?agreement=${data.id}`} className={buttonClass({ variant: "primary", size: "compact", className: "heading-action" })}><Plus size={15} aria-hidden="true" />{t("New task")}</Link></header>
      {tasks.length ? <ul className="contract-tasks">{tasks.map((task) => <li key={task.id}><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link><span className={task.status === "completed" ? "pill pill-won" : "pill"}>{t(taskStatuses[task.status])}</span>
        <small className="muted">{[task.due_on && t("Due {date}", { date: formatDay(task.due_on, undefined, t.locale) }), task.assignees.map(({ name }) => name).join(", ")].filter(Boolean).join(" · ")}</small></li>)}</ul> : <p className="work-empty">{t("No tasks yet.")}</p>}</Panel> },
    { id: "notes", label: t("Notes"), count: notes.length, content: <NotesPanel subject={{ type: "agreement", id: data.id }} notes={notes} now={now} /> },
    { id: "reminders", label: t("Reminders"), count: reminders.filter(({ done }) => !done).length, content: <RemindersPanel subject={{ type: "agreement", id: data.id }} reminders={reminders} staff={staff} viewerId={user.id} now={now} /> },
    { id: "activity", label: t("Emails and views"), content: <Panel className="work-panel contract-activity"><header className="work-heading"><Mail size={17} aria-hidden="true" /><h2>{t("Emails and views")}</h2></header>
      <dl>{data.created_by && <div><dt>{t("Written by")}</dt><dd>{data.created_by}</dd></div>}
        <div><dt>{t("Ready to sign since")}</dt><dd>{data.sent_at ? formatDate(data.sent_at, t.locale) : t("Not yet")}</dd></div>
        <div><dt>{t("Last emailed")}</dt><dd>{data.last_emailed_at ? formatDate(data.last_emailed_at, t.locale) : t("Never")}</dd></div></dl>
      {data.status !== "draft" && <CustomerViews type={kind} id={data.id} />}</Panel> },
  ];
  return <>
    <Link href={agreementBase[kind]} className="back-link no-print">{contract ? t("Back to contracts") : t("Back to proposals")}</Link>
    <div className="page-heading contract-heading">
      <div><p className="eyebrow">{contract ? t("Contract") : t("Proposal")} {data.number}</p><h1>{data.title}</h1>
        <p className="contract-meta"><AgreementStatusPill agreement={data} />{data.hidden_from_customer && <span className="pill pill-closed">{t("Hidden from the customer")}</span>}
          {data.customer ? <Link href={`/admin/customers/${data.customer.id}`}>{data.customer.name}</Link> : data.lead && <span><Link href={`/admin/leads/${data.lead.id}`}>{data.lead.name}</Link> {t("(lead)")}</span>}
          {data.project && <Link href={`/admin/projects/${data.project.id}`}>{data.project.name}</Link>}</p></div>
      <AgreementActions agreement={data} contacts={options.contacts} editable={editable} admin={user.role === "admin"} canMakeProject={can(user, "projects.manage")} gaps={[...(used?.data ?? []).filter(({ value }) => !value).map(({ label }) => t(label)), ...(used?.meta.unknown ?? []).map((name) => `{${name}}`)]} />
    </div>
    <AgreementForm kind={kind} agreement={data} party={party} options={options} fields={fields} editable={editable} today={todayInNewYork()} tabs={tabs} startTab={tab}
      letterhead={<AgreementLogo />} signedText={<AgreementBody agreement={data} />}
      notice={signed ? <p className="notice info no-print"><Lock size={16} aria-hidden="true" /> {contract ? t("This contract is signed, so not everything can be edited until the signature is removed.") : t("This proposal is signed, so not everything can be edited until the signature is removed.")}</p> : used?.meta.outdated ? <p className="notice warning no-print">{t("The customer's details changed after this was sent. Save it to show them the new ones.")}</p> : null} />
    <RecordTags type={kind} id={data.id} />
  </>;
}
