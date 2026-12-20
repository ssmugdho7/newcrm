import { DataTable } from "@/components/ui";
import { intlLocale, type T } from "@/lib/i18n";
import { dollars, kwh, type SolarEnvironment, type SolarFinance, type SolarMonth } from "@/lib/solar";

type ReportNumbers = {
  panel_count: number; panel_watts: number; system_kw: number; annual_consumption_kwh: number; annual_production_kwh: number; offset_pct: number;
  price_cents: number; year1_savings_cents: number; payback_years: number | null; lifetime_savings_cents: number;
  monthly: SolarMonth[]; finance: SolarFinance; environment: SolarEnvironment; years?: number;
};

/** The figures of an analysis: size, production, price, savings, the twelve months, the loan and the environment. */
export function SolarReportBody({ report, t }: { report: ReportNumbers; t: T }) {
  const locale = intlLocale(t.locale);
  const top = Math.max(1, ...report.monthly.flatMap((month) => [month.production_kwh, month.consumption_kwh]));
  const monthName = (month: number) => new Date(Date.UTC(2026, month - 1, 15)).toLocaleString(locale, { month: "short", timeZone: "UTC" });
  const years = report.years ?? 25;
  const figures: [string, string, string][] = [
    [t("System size"), `${report.system_kw.toLocaleString(locale, { maximumFractionDigits: 2 })} kW`, t("{count} panels of {watts} W", { count: report.panel_count, watts: Math.round(report.panel_watts) })],
    [t("Yearly production"), kwh(report.annual_production_kwh, locale), t("{share}% of your yearly use", { share: Math.round(report.offset_pct) })],
    [t("System price"), dollars(report.price_cents, locale), t("Before the 30% federal tax credit ({credit})", { credit: dollars(report.finance.tax_credit_cents, locale) })],
    [t("First-year savings"), dollars(report.year1_savings_cents, locale), t("On your electric bill")],
    [t("Pays for itself in"), report.payback_years ? t("{years} years", { years: report.payback_years.toLocaleString(locale, { maximumFractionDigits: 1 }) }) : t("Over {years} years", { years }), t("From bill savings")],
    [t("Savings over {years} years", { years }), dollars(report.lifetime_savings_cents, locale), t("After the system price")],
  ];
  return <div className="solar-report">
    <dl className="solar-figures">
      {figures.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>)}
    </dl>

    <h3>{t("Month by month")}</h3>
    <p className="muted">{t("Solar production against your electricity use. Bills use a monthly customer charge and an energy rate; extra production isn't counted as a credit.")}</p>
    <div className="solar-months" role="img" aria-label={t("Bar chart of solar production and electricity use for each month")}>
      {report.monthly.map((month) => <div key={month.month} className="solar-month">
        <div className="solar-bars" aria-hidden="true">
          <span className="solar-bar use" style={{ height: `${Math.round(month.consumption_kwh / top * 100)}%` }} />
          <span className="solar-bar made" style={{ height: `${Math.round(month.production_kwh / top * 100)}%` }} />
        </div>
        <small>{monthName(month.month)}</small>
      </div>)}
    </div>
    <p className="solar-legend"><span className="solar-key use" aria-hidden="true" /> {t("Use")} <span className="solar-key made" aria-hidden="true" /> {t("Solar production")}</p>
    <DataTable label={t("Month by month")} className="solar-month-table">
        <thead><tr><th scope="col">{t("Month")}</th><th scope="col">{t("Use")}</th><th scope="col">{t("Production")}</th><th scope="col">{t("Bill now")}</th><th scope="col">{t("Bill with solar")}</th><th scope="col">{t("Savings")}</th></tr></thead>
        <tbody>{report.monthly.map((month) => <tr key={month.month}>
          <th scope="row">{monthName(month.month)}</th><td>{kwh(month.consumption_kwh, locale)}</td><td>{kwh(month.production_kwh, locale)}</td>
          <td>{dollars(month.bill_without_cents, locale)}</td><td>{dollars(month.bill_with_cents, locale)}</td><td>{dollars(month.savings_cents, locale)}</td>
        </tr>)}</tbody>
    </DataTable>

    <div className="solar-columns">
      <section>
        <h3>{t("With a loan")}</h3>
        <dl className="solar-list">
          <div><dt>{t("Monthly payment")}</dt><dd>{dollars(report.finance.monthly_payment_cents, locale)}</dd></div>
          <div><dt>{t("Loan")}</dt><dd>{t("{apr}% APR for {months} months", { apr: report.finance.apr_pct, months: report.finance.term_months })}</dd></div>
          <div><dt>{t("Electric bill now")}</dt><dd>{dollars(report.finance.bill_before_cents, locale)}</dd></div>
          <div><dt>{t("Electric bill with solar")}</dt><dd>{dollars(report.finance.bill_after_cents, locale)}</dd></div>
          <div><dt>{t("Monthly difference")}</dt><dd>{dollars(report.finance.monthly_savings_cents, locale)}</dd></div>
        </dl>
      </section>
      <section>
        <h3>{t("For the environment, each year")}</h3>
        <dl className="solar-list">
          <div><dt>{t("CO2 avoided")}</dt><dd>{(report.environment.co2_kg / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} t</dd></div>
          <div><dt>{t("Like planting")}</dt><dd>{t("{count} trees", { count: report.environment.trees })}</dd></div>
          <div><dt>{t("Like taking off the road")}</dt><dd>{t("{count} cars", { count: report.environment.cars })}</dd></div>
        </dl>
      </section>
    </div>
    <p className="muted">{t("An estimate, not a quote: the final design, price and savings depend on a site visit and your utility's rates.")}</p>
  </div>;
}
