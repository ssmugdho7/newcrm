"use client";
import { useState } from "react";
import { usd, usdShort } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Month = { month: number; collected_cents: number; expenses_cents: number; invoiced_cents: number };
const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Grouped monthly bars: money collected vs money spent. One y-axis, two series, legend + hover tooltip + table view. */
export function CashChart({ months, year }: { months: Month[]; year: number }) {
  const t = useT();
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(1, ...months.flatMap((m) => [m.collected_cents, m.expenses_cents]));
  const step = niceStep(peak / 4);
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const W = 720, H = 240, left = 52, bottom = 26, plotW = W - left - 8, plotH = H - bottom - 10;
  const slot = plotW / 12, bar = Math.min(16, slot / 2 - 4);
  const y = (cents: number) => 10 + plotH - (cents / top) * plotH;
  const shown = active === null ? null : months[active];
  return <figure className="cash-chart">
    <figcaption className="chart-legend">
      <span><i className="swatch collected" aria-hidden="true" />{t("Collected")}</span>
      <span><i className="swatch expenses" aria-hidden="true" />{t("Expenses")}</span>
    </figcaption>
    <div className="chart-frame" onMouseLeave={() => setActive(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={t("Money collected and expenses by month in {year}", { year })} preserveAspectRatio="none">
        {ticks.map((tick) => <g key={tick} aria-hidden="true">
          <line x1={left} x2={W - 8} y1={y(tick)} y2={y(tick)} className="grid" />
          <text x={left - 8} y={y(tick)} className="axis" textAnchor="end" dominantBaseline="middle">{usdShort(tick)}</text>
        </g>)}
        {months.map((m, i) => {
          const x = left + i * slot + slot / 2;
          return <g key={m.month} className={active === i ? "hot" : undefined}>
            {active === i && <rect x={left + i * slot + 2} y={10} width={slot - 4} height={plotH} className="hover-band" rx={6} />}
            <path d={barPath(x - bar - 1, y(m.collected_cents), bar, 10 + plotH - y(m.collected_cents))} className="bar collected" />
            <path d={barPath(x + 1, y(m.expenses_cents), bar, 10 + plotH - y(m.expenses_cents))} className="bar expenses" />
            <text x={x} y={H - 8} className="axis" textAnchor="middle" aria-hidden="true">{t(names[m.month - 1])}</text>
            <rect x={left + i * slot} y={0} width={slot} height={H} fill="transparent" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} tabIndex={0} role="img"
              aria-label={t("{names}: collected {amount}, expenses {amount2}", { names: t(names[m.month - 1]), amount: usd(m.collected_cents), amount2: usd(m.expenses_cents) })} />
          </g>;
        })}
        <line x1={left} x2={W - 8} y1={10 + plotH} y2={10 + plotH} className="baseline" />
      </svg>
      {shown && active !== null && <div className={`chart-tip${active > 8 ? " end" : active < 2 ? " start" : ""}`} style={{ left: `${((left + active * slot + slot / 2) / W) * 100}%` }} role="status">
        <strong>{t(names[shown.month - 1])} {year}</strong>
        <span><i className="swatch collected" aria-hidden="true" />{t("Collected")} <b>{usd(shown.collected_cents)}</b></span>
        <span><i className="swatch expenses" aria-hidden="true" />{t("Expenses")} <b>{usd(shown.expenses_cents)}</b></span>
        <span className="net">{t("Net")} <b>{usd(shown.collected_cents - shown.expenses_cents)}</b></span>
      </div>}
    </div>
    <details className="chart-table">
      <summary>{t("Show as table")}</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={t("Monthly figures")}><table>
        <thead><tr><th>{t("Month")}</th><th className="numeric">{t("Invoiced")}</th><th className="numeric">{t("Collected")}</th><th className="numeric">{t("Expenses")}</th><th className="numeric">{t("Net")}</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.month}><th scope="row">{t(names[m.month - 1])}</th><td className="numeric">{usd(m.invoiced_cents)}</td><td className="numeric">{usd(m.collected_cents)}</td><td className="numeric">{usd(m.expenses_cents)}</td><td className="numeric">{usd(m.collected_cents - m.expenses_cents)}</td></tr>)}</tbody>
      </table></div>
    </details>
  </figure>;
}

function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const scaled = raw / power;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
}

/** Bar with 4px rounded data-end, square at the baseline. */
function barPath(x: number, top: number, width: number, height: number) {
  if (height <= 0) return "";
  const r = Math.min(4, width / 2, height);
  return `M${x},${top + height}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${top + height}Z`;
}
