import Link from "@/platform/link";
import { Panel } from "@/components/ui";
import type { ContractSummary } from "@/lib/agreements";
import { usd, usdShort } from "@/lib/sales";
import { useT } from "#use-t";

/** One bar per contract type, every type listed. The name and the amount are written beside each bar; choosing one filters the list. */
function TypeBars({ title, rows, format, exact }: { title: string; rows: { id: number | null; name: string; value: number }[]; format: (value: number) => string; exact: (value: number) => string }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return <Panel className="type-chart"><h2>{title}</h2>
    <ul>{rows.map((row, index) => <li key={row.id ?? 0}><Link href={`/admin/contracts?type=${row.id ?? 0}#contracts`} title={`${row.name}: ${exact(row.value)}`}>
      <span className="type-name">{row.name}</span>
      <span className="type-track"><span className={`type-bar tone-${index % 8}`} style={{ width: row.value ? `${Math.max(1.5, (row.value / max) * 100)}%` : 0 }} /></span>
      <span className="type-value">{format(row.value)}</span></Link></li>)}</ul>
  </Panel>;
}

export function ContractCharts({ types }: { types: ContractSummary["types"] }) {
  const t = useT();
  if (!types.length) return null;
  // The same order in both charts, so a type is on the same line and in the same colour.
  const rows = types.map((type) => ({ ...type, name: type.name ?? t("No type") }));
  return <div className="type-charts no-print">
    <TypeBars title={t("Contracts by type")} rows={rows.map((row) => ({ id: row.id, name: row.name, value: row.count }))} format={String} exact={(count) => count === 1 ? t("1 contract") : t("{count} contracts", { count })} />
    <TypeBars title={t("Contracts value by type (USD)")} rows={rows.map((row) => ({ id: row.id, name: row.name, value: row.value_cents }))} format={usdShort} exact={usd} />
  </div>;
}
