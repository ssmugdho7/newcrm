import Link from "next/link";
import { Download, UsersRound } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { formatDay, usd } from "@/lib/sales";
import { day, employmentLabels, hours, type TeamRow } from "@/lib/team";

export const metadata = { title: "Team and payroll" };

export default async function Team({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermission("hr.manage");
  const raw = await searchParams;
  const from = day(raw.from), to = day(raw.to);
  const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value));
  type Listing = { data: TeamRow[]; period: { from: string; to: string } };
  const result = await crmApi<Listing>(`/team?${query}`).then((listing) => ({ listing, invalid: false })).catch(async (error) => {
    if (!(error instanceof ApiError) || error.status !== 422) throw error;
    return { listing: await crmApi<Listing>("/team"), invalid: true };
  });
  const { listing: { data, period }, invalid } = result;
  const totalMinutes = data.reduce((sum, row) => sum + row.minutes, 0);
  const totalGross = data.reduce((sum, row) => sum + (row.estimated_gross_cents ?? 0), 0);
  return <>
    <div className="page-heading"><div><h1>Team and payroll</h1><p>Hours from the timesheet and estimated pay for each pay period.</p></div>
      <div className="heading-actions"><Link className={buttonClass()} href="/admin/team/activity">Active time</Link>
        <a className={buttonClass()} href={`/team-export?${new URLSearchParams(period)}`}><Download size={16} aria-hidden="true" />Export CSV</a></div></div>
    {invalid && <p className="notice error" role="alert">Choose a period of up to 3 months. Showing the last two weeks instead.</p>}
    <Panel>
      <form className="filter-bar" action="/admin/team">
        <label className="compact-field">From<input type="date" name="from" defaultValue={period.from} /></label>
        <label className="compact-field">To<input type="date" name="to" defaultValue={period.to} /></label>
        <button className="button secondary">Apply</button>
      </form>
      <div className="expense-total"><span>{formatDay(period.from)} – {formatDay(period.to)} · {hours(totalMinutes)} hours</span><strong>{usd(totalGross)}</strong></div>
      {data.length ? <DataTable label="Team"><thead><tr><th>Name</th><th>Role</th><th className="numeric">Rate</th><th className="numeric">Hours</th><th className="numeric">Est. gross</th></tr></thead>
        <tbody>{data.map((row) => <tr key={row.id}>
          <th scope="row"><Link href={`/admin/team/${row.id}`}>{row.name}</Link>{row.disabled && <div><small>Disabled</small></div>}</th>
          <td>{row.job_title ?? <span className="muted">—</span>}{row.employment_type && <div><small>{employmentLabels[row.employment_type]}</small></div>}{!row.has_record && <div><small className="muted">No pay details</small></div>}</td>
          <td className="numeric">{row.pay_rate_cents == null ? <span className="muted">—</span> : `${usd(row.pay_rate_cents)}${row.pay_type === "hourly" ? "/h" : "/yr"}`}</td>
          <td className="numeric">{hours(row.minutes)}</td>
          <td className="numeric">{row.estimated_gross_cents == null ? <span className="muted">{row.pay_type === "salary" ? "Salary" : "—"}</span> : <strong>{usd(row.estimated_gross_cents)}</strong>}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><UsersRound size={28} aria-hidden="true" /><h3>No staff yet</h3></div>}
      <p className="field-hint">Estimated gross is logged hours × hourly rate, before taxes and deductions. Salaried staff are paid outside this estimate.</p>
    </Panel>
  </>;
}
