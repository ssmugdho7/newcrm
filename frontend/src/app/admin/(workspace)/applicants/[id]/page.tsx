import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft, Download } from "lucide-react";
import styles from "@/components/applicants/applicants.module.css";
import { ReviewApplication } from "@/components/applicants/review-form";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { statusLabels, statusPill, type Application } from "@/lib/job-applications";
import { formatDay } from "@/lib/sales";
import { fileSize } from "@/lib/support";
import { formatDate } from "@/lib/crm";

export const generateMetadata = translatedTitle("Job applicant");

const tests: Record<string, string> = { construction: "Construction", safety: "Safety", behavior: "Work behavior", reliability: "Reliability" };

export default async function Applicant({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("hr.manage");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const { data: a } = await crmApi<{ data: Application }>(`/job-applications/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const facts: [string, string | null][] = [
    [t("Position"), t(a.position)], [t("Work type"), a.employment_type && t(a.employment_type)], [t("Experience"), a.experience], [t("Can start"), a.available_on && formatDay(a.available_on, undefined, t.locale)],
    [t("Education"), a.education && t(a.education)], [t("Lives in"), a.address], [t("Reference"), a.reference], [t("Emergency contact"), a.emergency_contact],
  ];
  return <>
    <Link className="back-link" href="/admin/applicants"><ArrowLeft size={16} aria-hidden="true" />{t("Job applicants")}</Link>
    <div className="page-heading"><div><h1>{a.name}</h1>
      <p><span className={`pill ${statusPill[a.status]}`}>{t(statusLabels[a.status])}</span> {t("Applied {date}", { date: formatDate(a.applied_at, t.locale) })}{a.reviewed_by && <> · {t("last updated by {reviewed_by}", { reviewed_by: a.reviewed_by })}</>}</p></div></div>
    <Panel><h2>{t("Contact")}</h2>
      <p className="pill-row"><a href={`tel:${a.phone.replace(/[^\d+]/g, "")}`}>{a.phone}</a> <a href={`mailto:${a.email}`}>{a.email}</a></p>
      <dl className={styles.facts}>{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {a.skills.length > 0 && <p className="pill-row">{a.skills.map((skill) => <span key={skill} className="pill">{t(skill)}</span>)}</p>}
    </Panel>
    {a.answers.length > 0 && <Panel><h2>{t("Answers")}</h2><ul className={styles.answers}>{a.answers.map((item) => <li key={item.question}><span>{t(item.question)}</span><strong>{item.answer === "yes" ? t("Yes") : t("No")}</strong></li>)}</ul></Panel>}
    {a.assessments && <Panel><h2>{t("Test scores from the old CRM")}</h2><ul className={styles.scores}>{Object.entries(a.assessments).map(([kind, result]) => <li key={kind}><span>{t(tests[kind] ?? kind)}</span><strong>{result.score}%</strong>{result.summary && <small className="muted">{result.summary}</small>}</li>)}</ul></Panel>}
    {a.about && <Panel><h2>{t("In their words")}</h2><p className={styles.text}>{a.about}</p></Panel>}
    <Panel><h2>{t("Files")}</h2>{a.files.length === 0 ? <p className="muted">{t("No files were sent.")}</p> : <ul className="plain-list">{a.files.map((file) => <li key={file.id}>
      <a className={buttonClass({ size: "compact" })} href={`/applicant-file/${a.id}/${file.id}`}><Download size={14} aria-hidden="true" />{file.kind === "resume" ? t("Resume") : t("Driver's license")}: {file.name}</a> <small className="muted">{fileSize(file.size)}</small></li>)}</ul>}
      {a.signed_at && <p className="muted">{t("Signed")}{a.signed_name && <> {t("as “{signed_name}”", { signed_name: a.signed_name })}</>} {t("on {date}.", { date: formatDate(a.signed_at, t.locale) })}</p>}</Panel>
    <Panel><h2>{t("Review")}</h2><ReviewApplication application={a} /></Panel>
  </>;
}
