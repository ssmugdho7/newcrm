import Link from "next/link";
import { UsersRound } from "lucide-react";
import { DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { businessZone } from "@/lib/follow-up";
import { formatDay } from "@/lib/sales";
import { activeTime, day, type ActivityRow } from "@/lib/team";

export const metadata = { title: "Active time" };

export default async function TeamActivity({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermission("hr.manage");
  const raw = await searchParams;
  const query = new URLSearchParams(Object.entries({ from: day(raw.from), to: day(raw.to) }).filter(([, value]) => value));
  type Listing = { data: ActivityRow[]; period: { from: string; to: string } };
  const { listing: { data, period }, invalid } = await crmApi<Listing>(`/team/activity?${query}`).then((listing) => ({ listing, invalid: false })).catch(async (error) => {
    if (!(error instanceof ApiError) || error.status !== 422) throw error;
    return { listing: await crmApi<Listing>("/team/activity"), invalid: true };
  });
  return <>
    <Link href="/admin/team" className="back-link">Back to team and payroll</Link>
    <div className="page-heading"><div><h1>Active time</h1><p>How long each person was using the CRM. It is not used for pay; hours come from the timesheet.</p></div></div>
    {invalid && <p className="notice error" role="alert">Choose a period of up to 3 months. Showing the last two weeks instead.</p>}
    <Panel>
      <form className="filter-bar" action="/admin/team/activity">
        <label className="compact-field">From<input type="date" name="from" defaultValue={period.from} /></label>
        <label className="compact-field">To<input type="date" name="to" defaultValue={period.to} /></label>
        <button className="button secondary">Apply</button>
      </form>
      <div className="expense-total"><span>{formatDay(period.from)} – {formatDay(period.to)}</span></div>
      {data.length ? <DataTable label="Active time"><thead><tr><th>Name</th><th className="numeric">Active</th><th className="numeric">Days</th><th className="numeric">Went idle</th><th>Last seen</th></tr></thead>
        <tbody>{data.map((row) => <tr key={row.id}>
          <th scope="row"><Link href={`/admin/team/${row.id}`}>{row.name}</Link>{row.disabled && <div><small>Disabled</small></div>}</th>
          <td className="numeric">{activeTime(row.active_seconds)}</td><td className="numeric">{row.days}</td><td className="numeric">{row.idle_count}</td>
          <td>{row.last_seen_at ? new Date(row.last_seen_at).toLocaleString("en-US", { timeZone: businessZone, dateStyle: "medium", timeStyle: "short" }) : <span className="muted">Not in this period</span>}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><UsersRound size={28} aria-hidden="true" /><h3>No staff yet</h3></div>}
    </Panel>
    <p className="field-hint">Time counts while the CRM is open in front and the mouse, keyboard or screen was used in the last 5 minutes. Pages visited are not recorded. Everyone can see their own time on their profile.</p>
  </>;
}
