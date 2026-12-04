import Link from "next/link";
import { BellRing } from "lucide-react";
import { ReminderList } from "@/components/follow-up/reminders-panel";
import { Panel } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { dayKey, type Reminder } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

export const metadata = { title: "Reminders" };

export default async function Reminders({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireUser("staff");
  const done = (await searchParams).view === "done";
  const { data } = await crmApi<{ data: Reminder[] }>(`/reminders?status=${done ? "done" : "open"}`);
  const today = dayKey(new Date(requestTime()));
  const groups = done ? [{ title: "Done", items: data }] : [
    { title: "Due now", items: data.filter((r) => r.due) },
    { title: "Later today", items: data.filter((r) => !r.due && dayKey(r.remind_at) === today) },
    { title: "Coming up", items: data.filter((r) => !r.due && dayKey(r.remind_at) > today) },
  ].filter((group) => group.items.length);
  return <>
    <div className="page-heading"><div><h1>Reminders</h1><p>Follow-ups you set, or that teammates set for you. Add new ones from a lead, customer, project or task.</p></div>
      <nav className="segmented" aria-label="Reminder view">
        <Link href="/admin/reminders" aria-current={!done ? "page" : undefined}>Open</Link>
        <Link href="/admin/reminders?view=done" aria-current={done ? "page" : undefined}>Done</Link>
      </nav>
    </div>
    {groups.length ? <div className="reminder-groups">{groups.map((group) => <Panel key={group.title} className="work-panel" aria-label={group.title}>
      <header className="work-heading"><h2>{group.title}</h2><span className="work-count">{group.items.length}</span></header>
      <ReminderList reminders={group.items} showSubject />
    </Panel>)}</div>
      : <Panel className="empty-state"><BellRing size={23} aria-hidden="true" /><h3>{done ? "Nothing finished yet" : "You're all caught up"}</h3>
        <p>{done ? "Reminders you tick off appear here." : "Open a lead or project and add a reminder so nothing slips."}</p></Panel>}
  </>;
}
