"use client";

import { startTransition, useActionState, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { importLeads } from "@/lib/lead-import-actions";
import type { LeadCatalog } from "@/lib/leads";
import type { StaffMember } from "@/lib/crm";
import { FileField } from "@/components/file-field";
import { StaffCheckboxes } from "@/components/staff-picker";
import { useT } from "@/components/i18n-provider";

export function LeadImportForm({ catalog, staff }: { catalog: LeadCatalog; staff: StaffMember[] }) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof importLeads>>, data: FormData) => {
    const answer = await importLeads(previous, data);
    if (answer.result && !answer.result.dry_run) form.current?.reset();
    return answer;
  }, {});
  const result = state.result;
  /** Sends the form without emptying it: after a check, the file and choices are still there to import. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(data));
  }
  return <form ref={form} action={action} onSubmit={submit} className="form-stack">
    <FileField label={t("CSV file")} name="file" required accept=".csv,text/csv" aria-describedby="import-hint" />
    <small id="import-hint" className="field-hint">{t("Save your spreadsheet as CSV. The first row names the columns, and a Name column is required. Up to 2,000 leads and 2 MB.")} <a href="/lead-import-template.csv" download>{t("Download a template")}</a>.</small>
    <div className="form-grid">
      <label className="field">{t("Status for every lead")}
        <select name="status" required defaultValue={catalog.statuses[0]?.key}>
          {catalog.statuses.map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}
        </select></label>
      <label className="field">{t("Source")}
        <select name="source" required defaultValue={catalog.sources.some((source) => source.key === "other") ? "other" : catalog.sources[0]?.key}>
          {catalog.sources.map((source) => <option key={source.key} value={source.key}>{source.name}</option>)}
        </select></label>
    </div>
    <StaffCheckboxes name="assignee_ids" legend={t("Assign to")} hint={t("Choose one or more people, or leave it empty.")} options={staff} />
    <label className="checkbox-row"><input type="checkbox" name="skip_duplicates" defaultChecked /> {t("Skip rows whose email is already a lead")}</label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {result && <div className={result.dry_run ? "notice" : "notice success"} role="status">
      <p><strong>{result.dry_run ? result.ready === 1 ? t("{ready} lead is ready to import.", { ready: result.ready }) : t("{ready} leads are ready to import.", { ready: result.ready }) : result.created === 1 ? t("Imported {created} lead.", { created: result.created }) : t("Imported {created} leads.", { created: result.created })}</strong>
        {result.skipped_count > 0 && ` ${result.skipped_count === 1 ? t("{skipped_count} row is skipped.", { skipped_count: result.skipped_count }) : t("{skipped_count} rows are skipped.", { skipped_count: result.skipped_count })}`}</p>
      <p>{result.columns.length ? t("Columns used: {columns}.", { columns: result.columns.join(", ") }) : t("Columns used: none.")}</p>
      {result.skipped.length > 0 && <ul className="import-skips">{result.skipped.map((skip) => <li key={skip.row}>{skip.name ? t("Row {row} ({name}): {reason}", { row: skip.row, name: skip.name, reason: skip.reason }) : t("Row {row}: {reason}", { row: skip.row, reason: skip.reason })}</li>)}</ul>}
    </div>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? t("Working…") : t("Check file")}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>{t("Import leads")}</Button>
    </div>
  </form>;
}
