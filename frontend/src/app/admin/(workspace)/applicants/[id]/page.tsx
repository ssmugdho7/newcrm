import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import styles from "@/components/applicants/applicants.module.css";
import { ReviewApplication } from "@/components/applicants/review-form";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { statusLabels, statusPill, type Application } from "@/lib/job-applications";
import { formatDay } from "@/lib/sales";
import { fileSize } from "@/lib/support";
import { formatDate } from "@/lib/crm";

export const metadata = { title: "Job applicant" };

const tests: Record<string, string> = { construction: "Construction", safety: "Safety", behavior: "Work behavior", reliability: "Reliability" };

export default async function Applicant({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("hr.manage");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const { data: a } = await crmApi<{ data: Application }>(`/job-applications/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const facts: [string, string | null][] = [
    ["Position", a.position], ["Work type", a.employment_type], ["Experience", a.experience], ["Can start", a.available_on && formatDay(a.available_on)],
    ["Education", a.education], ["Lives in", a.address], ["Reference", a.reference], ["Emergency contact", a.emergency_contact],
  ];
  return <>
    <Link className="back-link" href="/admin/applicants"><ArrowLeft size={16} aria-hidden="true" />Job applicants</Link>
    <div className="page-heading"><div><h1>{a.name}</h1>
      <p><span className={`pill ${statusPill[a.status]}`}>{statusLabels[a.status]}</span> Applied {formatDate(a.applied_at)}{a.reviewed_by && <> · last updated by {a.reviewed_by}</>}</p></div></div>
    <Panel><h2>Contact</h2>
      <p className="pill-row"><a href={`tel:${a.phone.replace(/[^\d+]/g, "")}`}>{a.phone}</a> <a href={`mailto:${a.email}`}>{a.email}</a></p>
      <dl className={styles.facts}>{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {a.skills.length > 0 && <p className="pill-row">{a.skills.map((skill) => <span key={skill} className="pill">{skill}</span>)}</p>}
    </Panel>
    {a.answers.length > 0 && <Panel><h2>Answers</h2><ul className={styles.answers}>{a.answers.map((item) => <li key={item.question}><span>{item.question}</span><strong>{item.answer === "yes" ? "Yes" : "No"}</strong></li>)}</ul></Panel>}
    {a.assessments && <Panel><h2>Test scores from the old CRM</h2><ul className={styles.scores}>{Object.entries(a.assessments).map(([kind, result]) => <li key={kind}><span>{tests[kind] ?? kind}</span><strong>{result.score}%</strong>{result.summary && <small className="muted">{result.summary}</small>}</li>)}</ul></Panel>}
    {a.about && <Panel><h2>In their words</h2><p className={styles.text}>{a.about}</p></Panel>}
    <Panel><h2>Files</h2>{a.files.length === 0 ? <p className="muted">No files were sent.</p> : <ul className="plain-list">{a.files.map((file) => <li key={file.id}>
      <a className={buttonClass({ size: "compact" })} href={`/applicant-file/${a.id}/${file.id}`}><Download size={14} aria-hidden="true" />{file.kind === "resume" ? "Resume" : "Driver's license"}: {file.name}</a> <small className="muted">{fileSize(file.size)}</small></li>)}</ul>}
      {a.signed_at && <p className="muted">Signed{a.signed_name && <> as “{a.signed_name}”</>} on {formatDate(a.signed_at)}.</p>}</Panel>
    <Panel><h2>Review</h2><ReviewApplication application={a} /></Panel>
  </>;
}
