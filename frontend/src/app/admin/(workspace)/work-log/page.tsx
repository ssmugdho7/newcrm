import Link from "next/link";
import { Button, Panel, buttonClass } from "@/components/ui";
import { NewEntry, WorkLogDays } from "@/components/work-log/work-log";
import { crmApi, requireUser } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import { hours, type WorkLog } from "@/lib/work-log";

export const metadata = { title: "Work log" };

const day = (value: string | undefined) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;

export default async function WorkLogPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; person?: string }> }) {
  const user = await requireUser("staff");
  const query = await searchParams;
  const params = new URLSearchParams();
  if (day(query.from)) params.set("from", day(query.from)!);
  if (day(query.to)) params.set("to", day(query.to)!);
  if (query.person === "all") params.set("user_id", "");
  else if (typeof query.person === "string" && /^\d{1,9}$/.test(query.person)) params.set("user_id", query.person);
  const log = await crmApi<WorkLog>(`/work-log?${params}`);
  const staff = log.meta.sees_everyone ? await crmApi<{ data: StaffMember[] }>("/staff").then((r) => r.data).catch(() => [] as StaffMember[]) : [];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const own = log.meta.user_id === user.id;
  const person = log.meta.user_id === null ? "all" : String(log.meta.user_id);
  return <div className="delivery-stack">
    <div className="page-heading"><div><p className="eyebrow">Team</p><h1>Work log</h1>
      <p>Note what you worked on each day. {log.meta.sees_everyone ? "You can also read everyone's log." : "Only you and the people who manage the team can read it."}</p></div></div>
    {own && <Panel><h2>Add to today&apos;s log</h2><NewEntry categories={log.meta.categories} today={today} /></Panel>}
    <Panel>
      <form className="filter-bar" action="/admin/work-log">
        <label className="field compact-field">From<input type="date" name="from" defaultValue={log.meta.from} /></label>
        <label className="field compact-field">To<input type="date" name="to" defaultValue={log.meta.to} /></label>
        {log.meta.sees_everyone && <label className="field compact-field">Person<select name="person" defaultValue={person}>
          <option value={user.id}>Me</option><option value="all">Everyone</option>
          {staff.filter((member) => member.id !== user.id).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>}
        <Button>Show</Button>
        {(query.from || query.to || query.person) && <Link className={buttonClass({ variant: "ghost" })} href="/admin/work-log">Reset</Link>}
      </form>
      <p className="muted">{log.data.length} {log.data.length === 1 ? "entry" : "entries"}{log.meta.minutes ? `, ${hours(log.meta.minutes)} logged` : ""}.</p>
      <WorkLogDays entries={log.data} categories={log.meta.categories} today={today} showPerson={log.meta.user_id === null || !own} />
    </Panel>
  </div>;
}
