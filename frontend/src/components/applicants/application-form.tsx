"use client";
import { useActionState } from "react";
import { FileField } from "@/components/file-field";
import { Button } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { submitJobApplication } from "@/lib/job-application-actions";
import type { ApplicationForm } from "@/lib/job-applications";
import styles from "./applicants.module.css";
import { todayInNewYork } from "@/lib/sales";

const ACCEPT = ".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,.heic,application/pdf,image/*";

/** The public job application (legacy Recruitment form). Field names match the API so staff see the same details. */
export function JobApplicationForm({ form }: { form: ApplicationForm }) {
  const questions = Object.keys(form.questions);
  const [state, action, pending] = useActionState(submitJobApplication.bind(null, questions), {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error" id={`${name}-error`}>{state.fields[name][0]}</small>;
  const today = todayInNewYork();
  return <form action={action} className="form-stack" key={state.stamp}>
    <fieldset className={styles.section}><legend>About you</legend>
      <div className="form-grid">
        <label className="field">First name<input name="first_name" required maxLength={100} autoComplete="given-name" />{error("first_name")}</label>
        <label className="field">Last name<input name="last_name" required maxLength={100} autoComplete="family-name" />{error("last_name")}</label>
      </div>
      <div className="form-grid">
        <label className="field">Email<input name="email" type="email" required maxLength={254} autoComplete="email" />{error("email")}</label>
        <label className="field">Phone<input name="phone" type="tel" required maxLength={50} autoComplete="tel" />{error("phone")}</label>
      </div>
      <label className="field">City and state (optional)<input name="address" maxLength={300} autoComplete="address-level2" placeholder="Tampa, FL" />{error("address")}</label>
    </fieldset>
    <fieldset className={styles.section}><legend>The job</legend>
      <div className="form-grid">
        <label className="field">Position<select name="position" required defaultValue=""><option value="" disabled>Choose a position</option>{form.positions.map((name) => <option key={name}>{name}</option>)}</select>{error("position")}</label>
        <label className="field">Work type<select name="employment_type" required defaultValue=""><option value="" disabled>Choose one</option>{form.employment.map((name) => <option key={name}>{name}</option>)}</select>{error("employment_type")}</label>
      </div>
      <div className="form-grid">
        <label className="field">Years of experience<input name="experience" required maxLength={50} placeholder="3 years" />{error("experience")}</label>
        <label className="field">Date you can start (optional)<input name="available_on" type="date" min={today} />{error("available_on")}</label>
        <label className="field">Education (optional)<select name="education" defaultValue=""><option value="">Choose one</option>{form.education.map((name) => <option key={name}>{name}</option>)}</select>{error("education")}</label>
      </div>
      <label className="field">Skills (optional)<input name="skills" maxLength={500} placeholder="Framing, drywall, shingles" /><small className="field-hint">Separate skills with commas.</small>{error("skills")}</label>
    </fieldset>
    <fieldset className={styles.section}><legend>A few questions</legend>
      {error("answers")}
      {Object.entries(form.questions).map(([key, question]) => <fieldset key={key} className={styles.question}><legend>{question}</legend>
        <label className="checkbox-row"><input type="radio" name={`answers.${key}`} value="yes" required /> Yes</label>
        <label className="checkbox-row"><input type="radio" name={`answers.${key}`} value="no" /> No</label>
      </fieldset>)}
    </fieldset>
    <fieldset className={styles.section}><legend>Files and references</legend>
      <div className="form-grid">
        <FileField name="resume" label="Resume (optional)" accept={ACCEPT} maxBytes={megabytes(10)} keep hint="PDF, Word or a photo, up to 10 MB." error={error("resume")} />
        <FileField name="license" label="Driver&apos;s license photo (optional)" accept={ACCEPT} maxBytes={megabytes(10)} keep hint="Only if the job needs driving." error={error("license")} />
      </div>
      <div className="form-grid">
        <label className="field">A work reference (optional)<input name="reference" maxLength={200} placeholder="Name and phone" />{error("reference")}</label>
        <label className="field">Emergency contact (optional)<input name="emergency_contact" maxLength={200} placeholder="Name, relation and phone" />{error("emergency_contact")}</label>
      </div>
      <label className="field">Anything else we should know (optional)<textarea name="about" rows={4} maxLength={3000} />{error("about")}</label>
    </fieldset>
    <fieldset className={styles.section}><legend>Sign</legend>
      <label className="checkbox-row"><input type="checkbox" name="agree" value="1" required /> The information in this application is true and complete.</label>{error("agree")}
      <label className="field">Type your full name to sign<input name="signed_name" required maxLength={200} autoComplete="name" />{error("signed_name")}</label>
    </fieldset>
    {/* Hidden from people; bots that fill every field are dropped. */}
    <div aria-hidden="true" className="visually-hidden"><label>Company fax<input name="company_fax" tabIndex={-1} autoComplete="off" /></label></div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? "Sending…" : "Send application"}</Button></div>
  </form>;
}
