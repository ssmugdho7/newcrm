"use client";

import { useState } from "react";
import { AlarmClock, Pencil, X } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteAlarm } from "@/lib/alarm-actions";
import { clockLabel, describeDays, timezoneLabel, type Alarm } from "@/lib/alarms";
import { AlarmForm, AlarmSoundUpload } from "./alarm-form";

type TaskOption = { id: number; name: string };

export function AlarmList({ alarms, tasks }: { alarms: Alarm[]; tasks: TaskOption[] }) {
  const [editing, setEditing] = useState<number | null>(null);
  if (!alarms.length) return <Panel className="lead-form"><p className="work-empty">No alarms yet. Add one above and it rings on the days you pick, in any CRM page you have open.</p></Panel>;
  return <ul className="alarm-list">
    {alarms.map((alarm) => <li key={alarm.id} className={alarm.active ? undefined : "is-off"}>
      <Panel className="lead-form">
        <div className="alarm-row">
          <span className="alarm-time"><AlarmClock size={18} aria-hidden="true" />{clockLabel(alarm.time)}</span>
          <div className="alarm-summary">
            <strong>{alarm.title}</strong>
            <small>{describeDays(alarm.days)} · {timezoneLabel(alarm.timezone)}{alarm.active ? "" : " · Off"}{alarm.email ? " · Email too" : ""}{alarm.sound === "custom" ? " · Own sound" : ""}</small>
            {alarm.task && <small>Task: {alarm.task.name}</small>}
            {alarm.active && alarm.next_fire_at && <small>Next: {nextLabel(alarm.next_fire_at, alarm.timezone)}</small>}
          </div>
          <div className="alarm-row-actions">
            <Button type="button" size="compact" aria-expanded={editing === alarm.id} onClick={() => setEditing(editing === alarm.id ? null : alarm.id)}
              aria-label={editing === alarm.id ? `Close ${alarm.title}` : `Edit ${alarm.title}`}>{editing === alarm.id ? <X size={16} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}</Button>
            <DeleteDialog quiet label="Delete" title="Delete this alarm?" description="It stops ringing and is removed for good." action={deleteAlarm.bind(null, alarm.id)} />
          </div>
        </div>
        {editing === alarm.id && <>
          {/* Keyed on the sound, so a new upload shows "Your own sound" picked instead of the old choice. */}
          <AlarmForm key={`${alarm.sound}:${alarm.audio_name ?? ""}`} alarm={alarm} tasks={tasks} onSaved={() => setEditing(null)} />
          <AlarmSoundUpload alarm={alarm} />
        </>}
      </Panel>
    </li>)}
  </ul>;
}

function nextLabel(iso: string, zone: string) {
  try {
    return new Date(iso).toLocaleString("en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return new Date(iso).toUTCString();
  }
}
