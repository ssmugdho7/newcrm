"use client";

import { useState } from "react";
import { AlarmClock, Pencil, X } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteAlarm } from "@/lib/alarm-actions";
import { clockLabel, describeDays, timezoneLabel, type Alarm } from "@/lib/alarms";
import { AlarmForm, AlarmSoundUpload } from "./alarm-form";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

type TaskOption = { id: number; name: string };

export function AlarmList({ alarms, tasks }: { alarms: Alarm[]; tasks: TaskOption[] }) {
  const t = useT();
  const [editing, setEditing] = useState<number | null>(null);
  if (!alarms.length) return <Panel className="lead-form"><p className="work-empty">{t("No alarms yet. Add one above and it rings on the days you pick, in any CRM page you have open.")}</p></Panel>;
  return <ul className="alarm-list">
    {alarms.map((alarm) => <li key={alarm.id} data-row="" className={alarm.active ? undefined : "is-off"}>
      <Panel className="lead-form">
        <div className="alarm-row">
          <span className="alarm-time"><AlarmClock size={18} aria-hidden="true" />{clockLabel(alarm.time)}</span>
          <div className="alarm-summary">
            <strong>{alarm.title}</strong>
            <small>{describeDays(alarm.days, t)} · {t(timezoneLabel(alarm.timezone))}{alarm.active ? "" : ` · ${t("Off")}`}{alarm.email ? ` · ${t("Email too")}` : ""}{alarm.sound === "custom" ? ` · ${t("Own sound")}` : ""}</small>
            {alarm.task && <small>{t("Task: {name}", { name: alarm.task.name })}</small>}
            {alarm.active && alarm.next_fire_at && <small>{t("Next: {next}", { next: nextLabel(alarm.next_fire_at, alarm.timezone, t) })}</small>}
          </div>
          <div className="alarm-row-actions">
            <Button type="button" size="compact" aria-expanded={editing === alarm.id} onClick={() => setEditing(editing === alarm.id ? null : alarm.id)}
              aria-label={editing === alarm.id ? t("Close {title}", { title: alarm.title }) : t("Edit {title}", { title: alarm.title })}>{editing === alarm.id ? <X size={16} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}</Button>
            <DeleteDialog quiet label={t("Delete")} title={t("Delete this alarm?")} description={t("It stops ringing and is removed for good.")} action={deleteAlarm.bind(null, alarm.id)} />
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

function nextLabel(iso: string, zone: string, t: T) {
  try {
    return new Date(iso).toLocaleString(intlLocale(t.locale), { timeZone: zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return new Date(iso).toUTCString();
  }
}
