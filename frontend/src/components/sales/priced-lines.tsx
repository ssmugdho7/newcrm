import type { ReactNode } from "react";
import { DataTable } from "@/components/ui";
import { formatQuantity, formatRate, leftOut, lineCents, taxLabel, usd, type SalesItem, type TaxRow } from "@/lib/sales";
import { useT } from "#use-t";

type Totals = { subtotal_cents: number; discount_cents: number; adjustment_cents?: number; total_cents: number; taxes: TaxRow[] };

/** The lines of a document or proposal as the customer reads them, with what they come to. */
export function PricedLines({ items, totals, children }: { items: SalesItem[]; totals: Totals; /** Rows after the total. */ children?: ReactNode }) {
  const t = useT();
  const adjustment = totals.adjustment_cents ?? 0;
  return <>
    <DataTable label={t("Document line items")}><thead><tr><th>{t("Description")}</th><th className="numeric">{t("Qty")}</th><th className="numeric">{t("Unit price")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
      <tbody>{items.map((item, index) => <tr key={index} className={leftOut(item) ? "left-out" : undefined}><th scope="row">{item.description}{item.optional && <span className="pill optional-pill">{leftOut(item) ? t("Optional, not in the total") : t("Optional")}</span>}{item.details && <small className="line-details">{item.details}</small>}{item.taxes?.length ? <small className="muted line-taxes">{item.taxes.map(taxLabel).join(" · ")}</small> : null}</th>
        <td className="numeric">{formatQuantity(item.quantity)}{item.unit && ` ${item.unit}`}</td><td className="numeric">{usd(item.unit_cents)}</td><td className="numeric">{usd(lineCents(item.quantity, item.unit_cents))}</td></tr>)}</tbody>
    </DataTable>
    <dl className="sales-totals sheet">
      {(totals.discount_cents > 0 || totals.taxes.some(({ cents }) => cents > 0)) && <div><dt>{t("Subtotal")}</dt><dd>{usd(totals.subtotal_cents)}</dd></div>}
      {totals.discount_cents > 0 && <div><dt>{t("Discount")}</dt><dd>−{usd(totals.discount_cents)}</dd></div>}
      {totals.taxes.map((row) => <div key={`${row.name}|${row.rate_milli}`}><dt>{row.name} ({formatRate(row.rate_milli)})</dt><dd>{usd(row.cents)}</dd></div>)}
      {adjustment !== 0 && <div><dt>{t("Adjustment")}</dt><dd>{adjustment < 0 ? "−" : ""}{usd(Math.abs(adjustment))}</dd></div>}
      <div className="grand"><dt>{t("Total")}</dt><dd>{usd(totals.total_cents)}</dd></div>
      {children}
    </dl>
  </>;
}
