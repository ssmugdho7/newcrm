"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { importItems } from "@/lib/item-import-actions";

export function ItemImportForm() {
  const [state, action, pending] = useActionState(importItems, {});
  const result = state.result;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return <form action={action} className="form-stack">
    <label className="field">CSV file<input type="file" name="file" required accept=".csv,text/csv" aria-describedby="item-import-hint" /></label>
    <small id="item-import-hint" className="field-hint">Save your spreadsheet as CSV. The first row names the columns: Description and Rate are required; Long description, Unit and Group are optional. Groups that don&apos;t exist yet are created. Up to 2,000 items and 2 MB. <a href="/price-list-import-template.csv" download>Download a template</a>.</small>
    <fieldset className="choice-list">
      <legend>When an item with the same description is already in the price list</legend>
      <label className="checkbox-row"><input type="radio" name="existing" value="skip" defaultChecked /> Skip that row</label>
      <label className="checkbox-row"><input type="radio" name="existing" value="update" /> Update its price, and any details the file fills in</label>
    </fieldset>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    {result && <div className={result.dry_run ? "notice" : "notice success"} role="status">
      <p><strong>{result.dry_run
        ? `Ready: ${count(result.new, "new item", "new items")}, ${count(result.updated, "update", "updates")}.`
        : `Imported ${count(result.new, "new item", "new items")} and updated ${count(result.updated, "item", "items")}.`}</strong>
        {result.skipped_count > 0 && ` ${count(result.skipped_count, "row is", "rows are")} skipped.`}</p>
      {result.new_groups.length > 0 && <p>{result.dry_run ? "New groups to create" : "New groups"}: {result.new_groups.join(", ")}.</p>}
      <p>Columns used: {result.columns.length ? result.columns.join(", ").replaceAll("_", " ") : "none"}.</p>
      {result.skipped.length > 0 && <ul className="import-skips">{result.skipped.map((skip) => <li key={skip.row}>Row {skip.row}{skip.name ? ` (${skip.name})` : ""}: {skip.reason}</li>)}</ul>}
    </div>}
    <div className="form-actions">
      <Button name="intent" value="check" disabled={pending}>{pending ? "Working…" : "Check file"}</Button>
      <Button variant="primary" name="intent" value="import" disabled={pending}>Import items</Button>
    </div>
  </form>;
}
