"use client";

import { useActionState } from "react";
import { FileField } from "@/components/file-field";
import { Button } from "@/components/ui";
import { ImportResultNotice } from "@/components/leads/import-result";
import { importCustomers } from "@/lib/customer-actions";
import { megabytes } from "@/lib/files";
import { useT } from "@/components/i18n-provider";

export function CustomerImportForm({ groups }: { groups: { id: number; name: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(importCustomers, {});
  return <form action={action} className="form-stack">
    <FileField name="file" label={t("CSV file")} required accept=".csv,text/csv" maxBytes={megabytes(2)} keep={!state.result || state.result.dry_run}
      hint={<>{t("Save your spreadsheet as CSV. The first row names the columns, and a Name or Company column is required. Up to 2,000 customers and 2 MB.")} <a href="/customer-import-template.csv" download>{t("Download a template")}</a>.</>} />
    {groups.length > 0 && <fieldset className="staff-picker"><legend>{t("Groups for every customer in the file")}</legend><div className="staff-options">{groups.map((group) => <label key={group.id} className="staff-option"><input type="checkbox" name="group_ids" value={group.id} /> {group.name}</label>)}</div></fieldset>}
    <p className="field-hint">{t("The contacts are added without portal access, and nobody gets an email. A row is skipped when a customer with that name, or a person with that email, is already here.")}</p>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {state.result && <ImportResultNotice result={state.result}>{state.result.dry_run ? state.result.ready === 1 ? t("1 customer is ready to import.") : t("{ready} customers are ready to import.", { ready: state.result.ready }) : state.result.created === 1 ? t("Imported 1 customer.") : t("Imported {created} customers.", { created: state.result.created })}</ImportResultNotice>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? t("Working…") : t("Check file")}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>{t("Import customers")}</Button>
    </div>
  </form>;
}
