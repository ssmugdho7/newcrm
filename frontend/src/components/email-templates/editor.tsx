"use client";

import { useActionState, useId, useRef } from "react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel } from "@/components/ui";
import { resetEmailTemplate, saveEmailTemplate, type TemplateState } from "@/lib/email-template-actions";
import type { EmailTemplate } from "@/lib/email-templates";
import { useT } from "@/components/i18n-provider";

export function EmailTemplateEditor({ template }: { template: EmailTemplate }) {
  const t = useT();
  const [state, action, pending] = useActionState<TemplateState, FormData>(saveEmailTemplate.bind(null, template.key, template.locale), {});
  const body = useRef<HTMLTextAreaElement>(null);
  const subjectError = useId();
  const bodyError = useId();
  const hint = useId();

  /** Puts {field} where the cursor is in the body. */
  function insert(name: string) {
    const area = body.current;
    if (!area) return;
    const start = area.selectionStart ?? area.value.length;
    const end = area.selectionEnd ?? start;
    area.setRangeText(`{${name}}`, start, end, "end");
    area.focus();
  }

  return <>
    <Panel className="work-panel">
      <form action={action} className="form-stack">
        <label className="field">{t("Subject")}
          <input name="subject" defaultValue={template.subject} maxLength={200} required
            aria-invalid={state.fields?.subject ? true : undefined} aria-describedby={state.fields?.subject ? subjectError : undefined} /></label>
        {state.fields?.subject && <p className="field-error" id={subjectError}>{t(state.fields.subject[0])}</p>}
        <label className="field">{t("Message")}
          <textarea ref={body} name="body" defaultValue={template.body} rows={14} maxLength={5000} required className="email-template-body"
            aria-invalid={state.fields?.body ? true : undefined} aria-describedby={`${hint}${state.fields?.body ? ` ${bodyError}` : ""}`} /></label>
        {state.fields?.body && <p className="field-error" id={bodyError}>{t(state.fields.body[0])}</p>}
        <p className="field-hint" id={hint}>{t("Leave a blank line between paragraphs. The first paragraph is the greeting.")} <code>{"{button}"}</code> {t("is where the link button goes. A paragraph that uses a field with no value (for example an invoice without a due date) is left out. HTML is shown as typed.")}</p>
        <div className="email-template-fields" role="group" aria-label={t("Fields you can use")}>
          {[...template.fields, { name: "button", description: t("The link button") }].map((field) => <button type="button" key={field.name} className="pill tag-pill"
            title={t(field.description)} onClick={() => insert(field.name)}>{`{${field.name}}`}<span className="visually-hidden">: {t(field.description)}</span></button>)}
        </div>
        <details className="email-template-help"><summary>{t("What each field means")}</summary>
          <dl>{template.fields.map((field) => <div key={field.name}><dt><code>{`{${field.name}}`}</code></dt><dd>{t(field.description)}</dd></div>)}</dl></details>
        {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
        <div className="form-actions">
          <Button type="submit" name="intent" value="preview" disabled={pending}>{t("Preview")}</Button>
          <Button type="submit" name="intent" value="save" variant="primary" disabled={pending}>{pending ? t("Working…") : t("Save wording")}</Button>
        </div>
      </form>
    </Panel>
    {state.preview && <Panel className="work-panel email-preview" aria-labelledby="email-preview-heading">
      <h2 id="email-preview-heading">{t("Preview with sample details")}</h2>
      <p className="email-preview-subject"><span className="muted">{t("Subject:")}</span> {state.preview.subject}</p>
      <div className="email-preview-body">
        <p><strong>{state.preview.greeting}</strong></p>
        {state.preview.before.map((line, index) => <p key={`b${index}`} className="pre-line">{line}</p>)}
        {state.preview.has_button && <p><span className="email-preview-button">{t("Button")}</span></p>}
        {state.preview.after.map((line, index) => <p key={`a${index}`} className="pre-line">{line}</p>)}
      </div>
    </Panel>}
    {template.customized && <Panel className="work-panel">
      <h2>{t("Standard wording")}</h2>
      <p className="muted">{t("Going back to the standard wording removes your changes to this email.")}</p>
      <p className="email-preview-subject"><span className="muted">{t("Subject:")}</span> {template.default_subject}</p>
      <p className="pre-line email-preview-body">{template.default_body}</p>
      <DeleteDialog label={t("Reset to standard wording")} title={t("Reset “{label}”?", { label: t(template.label) })} submitLabel={t("Reset")}
        description={t("Your wording for this email is removed and the standard wording is used from the next email on.")} action={resetEmailTemplate.bind(null, template.key, template.locale)} />
    </Panel>}
  </>;
}
