"use client";

import type { ReactNode } from "react";
import type { ImportResult } from "@/lib/lead-import-actions";
import { useT } from "@/components/i18n-provider";

/** What a checked or imported file holds: how many rows, which columns were read and which rows were left out. */
export function ImportResultNotice({ result, children }: { result: ImportResult; children: ReactNode }) {
  const t = useT();
  return <div className={result.dry_run ? "notice" : "notice success"} role="status">
    <p><strong>{children}</strong>
      {result.skipped_count > 0 && ` ${result.skipped_count === 1 ? t("{skipped_count} row is skipped.", { skipped_count: result.skipped_count }) : t("{skipped_count} rows are skipped.", { skipped_count: result.skipped_count })}`}</p>
    <p>{result.columns.length ? t("Columns used: {columns}.", { columns: result.columns.join(", ") }) : t("Columns used: none.")}</p>
    {result.skipped.length > 0 && <ul className="import-skips">{result.skipped.map((skip) => <li key={skip.row}>{skip.name ? t("Row {row} ({name}): {reason}", { row: skip.row, name: skip.name, reason: skip.reason }) : t("Row {row}: {reason}", { row: skip.row, reason: skip.reason })}</li>)}</ul>}
  </div>;
}
