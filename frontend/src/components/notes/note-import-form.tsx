"use client";

import { useActionState } from "react";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";
import { ImportResultNotice } from "@/components/leads/import-result";
import { Button } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { importNotes } from "@/lib/note-actions";

export function NoteImportForm() {
  const t = useT();
  const [state, action, pending] = useActionState(importNotes, {});
  const { result } = state;
  return <form action={action} className="form-stack">
    <FileField name="file" label={t("CSV file")} required accept=".csv,text/csv" maxBytes={megabytes(2)} keep={!result || result.dry_run} hint={<>{t("Save your spreadsheet as CSV. The first row names the columns: description is required. Up to 1,000 notes and 2 MB.")} <a href={`${import.meta.env.BASE_URL}note-import-template.csv`} download>{t("Download a template")}</a>.</>} />
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {result && <ImportResultNotice result={result}>{result.dry_run ? result.ready === 1 ? t("1 note is ready to import.") : t("{count} notes are ready to import.", { count: result.ready }) : result.created === 1 ? t("Imported 1 note.") : t("Imported {count} notes.", { count: result.created })}</ImportResultNotice>}
    <div className="form-actions"><Button name="intent" value="check" disabled={pending}>{pending ? t("Working…") : t("Check file")}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>{t("Import notes")}</Button></div>
  </form>;
}
