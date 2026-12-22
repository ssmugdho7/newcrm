"use client";

import { startTransition, useActionState, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { importItems } from "@/lib/item-import-actions";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";

export function ItemImportForm() {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof importItems>>, data: FormData) => {
    const answer = await importItems(previous, data);
    if (answer.result && !answer.result.dry_run) form.current?.reset();
    return answer;
  }, {});
  const result = state.result;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  /** Sends the form without emptying it: after a check, the file and choices are still there to import. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(data));
  }
  return <form ref={form} action={action} onSubmit={submit} className="form-stack">
    <FileField label={t("CSV file")} name="file" required accept=".csv,text/csv" aria-describedby="item-import-hint" />
    <small id="item-import-hint" className="field-hint">{t("Save your spreadsheet as CSV. The first row names the columns: Description and Rate are required; Long description, Unit and Group are optional. Groups that don't exist yet are created. Up to 2,000 items and 2 MB.")} <a href="/price-list-import-template.csv" download>{t("Download a template")}</a>.</small>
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
