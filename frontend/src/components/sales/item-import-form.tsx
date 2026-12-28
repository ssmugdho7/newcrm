"use client";

import { useActionState } from "react";
import { FileField } from "@/components/file-field";
import { Button } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { importItems } from "@/lib/item-import-actions";
import { useT } from "@/components/i18n-provider";

export function ItemImportForm() {
  const t = useT();
  const [state, action, pending] = useActionState(importItems, {});
  const result = state.result;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return <form action={action} className="form-stack">
    <FileField name="file" label={t("CSV file")} required accept=".csv,text/csv" maxBytes={megabytes(2)} keep={!result || result.dry_run} hint={<>{t("Save your spreadsheet as CSV. The first row names the columns: Description and Rate are required; Long description, Unit and Group are optional. Groups that don't exist yet are created. Up to 2,000 items and 2 MB.")} <a href={`${import.meta.env.BASE_URL}price-list-import-template.csv`} download>{t("Download a template")}</a>.</>} />
    <fieldset className="choice-list">
      <legend>{t("When an item with the same description is already in the price list")}</legend>
      <label className="checkbox-row"><input type="radio" name="existing" value="skip" defaultChecked /> {t("Skip that row")}</label>
      <label className="checkbox-row"><input type="radio" name="existing" value="update" /> {t("Update its price, and any details the file fills in")}</label>
    </fieldset>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {result && <div className={result.dry_run ? "notice" : "notice success"} role="status">
      <p><strong>{result.dry_run
        ? t("Ready: {new}, {updated}.", { new: count(result.new, "new item", "new items"), updated: count(result.updated, "update", "updates") })
        : t("Imported {new} and updated {updated}.", { new: count(result.new, "new item", "new items"), updated: count(result.updated, "item", "items") })}</strong>
        {result.skipped_count > 0 && ` ${t("{skipped_count} skipped.", { skipped_count: count(result.skipped_count, "row is", "rows are") })}`}</p>
      {result.new_groups.length > 0 && <p>{result.dry_run ? t("New groups to create") : t("New groups")}: {result.new_groups.join(", ")}.</p>}
      <p>{result.columns.length ? t("Columns used: {columns}.", { columns: result.columns.join(", ").replaceAll("_", " ") }) : t("Columns used: none.")}</p>
      {result.skipped.length > 0 && <ul className="import-skips">{result.skipped.map((skip) => <li key={skip.row}>{skip.name ? t("Row {row} ({name}): {reason}", { row: skip.row, name: skip.name, reason: skip.reason }) : t("Row {row}: {reason}", { row: skip.row, reason: skip.reason })}</li>)}</ul>}
    </div>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? t("Working…") : t("Check file")}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>{t("Import items")}</Button>
    </div>
  </form>;
}
