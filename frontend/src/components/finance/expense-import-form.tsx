"use client";

import { useActionState } from "react";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";
import { ImportResultNotice } from "@/components/leads/import-result";
import { ManagedField } from "@/components/lists/managed-field";
import { Button } from "@/components/ui";
import { importExpenses } from "@/lib/expense-actions";
import { megabytes } from "@/lib/files";
import type { ExpenseCategory } from "@/lib/finance";
import { listChoices } from "@/lib/managed-lists";

export function ExpenseImportForm({ categories }: { categories: ExpenseCategory[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(importExpenses, {});
  const { result } = state;
  return <form action={action} className="form-stack">
    <FileField name="file" label={t("CSV file")} required accept=".csv,text/csv" maxBytes={megabytes(2)} keep={!result || result.dry_run} hint={<>{t("Save your spreadsheet as CSV. The first row names the columns: Date, Amount and Name are required. Up to 2,000 expenses and 2 MB.")} <a href={`${import.meta.env.BASE_URL}expense-import-template.csv`} download>{t("Download a template")}</a>.</>} />
    <ManagedField list="expense-categories" label={t("Category for rows without one")} name="category" required options={listChoices(categories, t)} start={categories.some(({ key }) => key === "other") ? "other" : categories[0]?.key}>
      <small className="field-hint">{t("Also for a category that isn't on your list.")}</small></ManagedField>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {result && <ImportResultNotice result={result}>{result.dry_run ? result.ready === 1 ? t("1 expense is ready to import.") : t("{count} expenses are ready to import.", { count: result.ready }) : result.created === 1 ? t("Imported 1 expense.") : t("Imported {count} expenses.", { count: result.created })}</ImportResultNotice>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? t("Working…") : t("Check file")}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>{t("Import expenses")}</Button>
    </div>
  </form>;
}
