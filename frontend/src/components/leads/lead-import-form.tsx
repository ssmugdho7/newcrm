"use client";

import { useActionState } from "react";
import { FileField } from "@/components/file-field";
import { Button } from "@/components/ui";
import { ImportResultNotice } from "./import-result";
import { ManagedField } from "@/components/lists/managed-field";
import { PeoplePicker } from "@/components/people-picker";
import { megabytes } from "@/lib/files";
import { importLeads } from "@/lib/lead-import-actions";
import type { LeadCatalog } from "@/lib/leads";
import { listChoices } from "@/lib/managed-lists";
import type { StaffMember } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";

export function LeadImportForm({ catalog, staff }: { catalog: LeadCatalog; staff: StaffMember[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(importLeads, {});
  const result = state.result;
  return <form action={action} className="form-stack">
    <FileField name="file" label={t("CSV file")} required accept=".csv,text/csv" maxBytes={megabytes(2)} keep={!result || result.dry_run} hint={<>{t("Save your spreadsheet as CSV. The first row names the columns, and a Name column is required. Up to 2,000 leads and 2 MB.")} <a href={`${import.meta.env.BASE_URL}lead-import-template.csv`} download>{t("Download a template")}</a>.</>} />
    <div className="form-grid">
      <ManagedField list="lead-statuses" label={t("Status for every lead")} name="status" required options={listChoices(catalog.statuses)} start={catalog.statuses[0]?.key} />
      <ManagedField list="lead-sources" label={t("Source")} name="source" required options={listChoices(catalog.sources)} start={catalog.sources.some((source) => source.key === "other") ? "other" : catalog.sources[0]?.key} />
    </div>
    <PeoplePicker name="assignee_ids" legend={t("Assign to")} options={staff} hint={t("Everyone chosen gets every lead in the file.")} />
    <label className="checkbox-row"><input type="checkbox" name="skip_duplicates" defaultChecked /> {t("Skip rows whose email is already a lead")}</label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {result && <ImportResultNotice result={result}>{result.dry_run ? result.ready === 1 ? t("{ready} lead is ready to import.", { ready: result.ready }) : t("{ready} leads are ready to import.", { ready: result.ready }) : result.created === 1 ? t("Imported {created} lead.", { created: result.created }) : t("Imported {created} leads.", { created: result.created })}</ImportResultNotice>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? t("Working…") : t("Check file")}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>{t("Import leads")}</Button>
    </div>
  </form>;
}
