"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { importLeads } from "@/lib/lead-import-actions";
import type { LeadCatalog } from "@/lib/leads";
import type { StaffMember } from "@/lib/crm";

export function LeadImportForm({ catalog, staff }: { catalog: LeadCatalog; staff: StaffMember[] }) {
  const [state, action, pending] = useActionState(importLeads, {});
  const result = state.result;
  return <form action={action} className="form-stack">
    <label className="field">CSV file<input type="file" name="file" required accept=".csv,text/csv" aria-describedby="import-hint" /></label>
    <small id="import-hint" className="field-hint">Save your spreadsheet as CSV. The first row names the columns, and a Name column is required. Up to 2,000 leads and 2 MB. <a href="/lead-import-template.csv" download>Download a template</a>.</small>
    <div className="form-grid">
      <label className="field">Status for every lead
        <select name="status" required defaultValue={catalog.statuses[0]?.key}>
          {catalog.statuses.map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}
        </select></label>
      <label className="field">Source
        <select name="source" required defaultValue={catalog.sources.some((source) => source.key === "other") ? "other" : catalog.sources[0]?.key}>
          {catalog.sources.map((source) => <option key={source.key} value={source.key}>{source.name}</option>)}
        </select></label>
      <label className="field">Assign to
        <select name="assigned_to" defaultValue="">
          <option value="">Nobody</option>
          {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select></label>
    </div>
    <label className="checkbox-row"><input type="checkbox" name="skip_duplicates" defaultChecked /> Skip rows whose email is already a lead</label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    {result && <div className={result.dry_run ? "notice" : "notice success"} role="status">
      <p><strong>{result.dry_run ? `${result.ready} ${result.ready === 1 ? "lead is" : "leads are"} ready to import.` : `Imported ${result.created} ${result.created === 1 ? "lead" : "leads"}.`}</strong>
        {result.skipped_count > 0 && ` ${result.skipped_count} ${result.skipped_count === 1 ? "row is" : "rows are"} skipped.`}</p>
      <p>Columns used: {result.columns.length ? result.columns.join(", ") : "none"}.</p>
      {result.skipped.length > 0 && <ul className="import-skips">{result.skipped.map((skip) => <li key={skip.row}>Row {skip.row}{skip.name ? ` (${skip.name})` : ""}: {skip.reason}</li>)}</ul>}
    </div>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? "Working…" : "Check file"}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>Import leads</Button>
    </div>
  </form>;
}
