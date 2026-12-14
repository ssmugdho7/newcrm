import { AlarmForm } from "@/components/alarms/alarm-form";
import { AlarmList } from "@/components/alarms/alarm-list";
import { Panel } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import type { Alarm } from "@/lib/alarms";

export const metadata = { title: "My alarms" };

export default async function AlarmsPage() {
  await requireUser("staff");
  const [{ data: alarms }, tasks] = await Promise.all([
    crmApi<{ data: Alarm[] }>("/alarms"),
    crmApi<{ data: { id: number; name: string; status: string }[] }>("/tasks").then((page) => page.data.filter((task) => task.status !== "completed").map(({ id, name }) => ({ id, name }))).catch(() => []),
  ]);
  return <div className="delivery-stack">
    <div className="page-heading"><div><p className="eyebrow">Just for you</p><h1>My alarms</h1>
      <p>Daily reminders that ring at a set time on the days you choose. They show in any CRM page you have open and in your notifications. Nobody else sees them.</p></div></div>
    <Panel className="lead-form"><h2>New alarm</h2><AlarmForm tasks={tasks} /></Panel>
    <AlarmList alarms={alarms} tasks={tasks} />
  </div>;
}
