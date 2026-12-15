"use client";

import { useActionState, useState } from "react";
import { Play, Save, Upload } from "lucide-react";
import { Button } from "@/components/ui";
import { saveAlarm, uploadAlarmSound, type AlarmState } from "@/lib/alarm-actions";
import { alarmSounds, alarmTimezones, weekdays, type Alarm, type AlarmSound } from "@/lib/alarms";
import { playAlarmSound } from "./sound";

type TaskOption = { id: number; name: string };

export function AlarmForm({ alarm, tasks, onSaved }: { alarm?: Alarm; tasks: TaskOption[]; onSaved?: () => void }) {
  const [state, action, pending] = useActionState<AlarmState, FormData>(async (previous, data) => {
    const next = await saveAlarm(alarm?.id ?? null, previous, data);
    if (next.saved) onSaved?.();
    return next;
  }, {});
  const [sound, setSound] = useState<AlarmSound>(alarm?.sound ?? "chime");
  const error = (name: string) => state.fields?.[name]?.[0];
  const days = new Set(alarm?.days ?? [1, 2, 3, 4, 5]);
  const options = alarm?.task && !tasks.some((task) => task.id === alarm.task!.id) ? [alarm.task, ...tasks] : tasks;
  const prefix = alarm ? `alarm-${alarm.id}` : "alarm-new";

  return <form action={action} className="alarm-form" key={state.stamp}>
    <div className="form-grid">
      <label className="field">What to remember<input name="title" required maxLength={160} defaultValue={alarm?.title} placeholder="Check the crew schedule"
        aria-invalid={Boolean(error("title"))} /></label>
      <label className="field">Time<input name="time" type="time" required defaultValue={alarm?.time ?? "09:00"} aria-invalid={Boolean(error("time"))} /></label>
    </div>
    {error("title") && <small className="field-error">{error("title")}</small>}
    {error("time") && <small className="field-error">{error("time")}</small>}
    <fieldset className="alarm-days" aria-describedby={error("days") ? `${prefix}-days-error` : undefined}>
      <legend>Days</legend>
      {weekdays.map((item) => <label key={item.day} className="day-chip">
        <input type="checkbox" name="days" value={item.day} defaultChecked={days.has(item.day)} /><span aria-hidden="true">{item.short}</span><span className="visually-hidden">{item.label}</span>
      </label>)}
    </fieldset>
    {error("days") && <small id={`${prefix}-days-error`} className="field-error">{error("days")}</small>}
    <div className="form-grid">
      <label className="field">Time zone<select name="timezone" defaultValue={alarm?.timezone ?? "America/New_York"}>
        {alarmTimezones.map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}
        {alarm && !alarmTimezones.some((zone) => zone.value === alarm.timezone) && <option value={alarm.timezone}>{alarm.timezone}</option>}
      </select></label>
      <div className="alarm-sound">
        <label className="field">Sound<select name="sound" value={sound} onChange={(event) => setSound(event.target.value as AlarmSound)}>
          {alarmSounds.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          {alarm?.audio_name && <option value="custom">Your own sound ({alarm.audio_name})</option>}
        </select></label>
        <Button type="button" size="compact" onClick={() => playAlarmSound(sound, alarm?.id)} disabled={sound === "none"} aria-label="Play the sound"><Play size={16} aria-hidden="true" /></Button>
      </div>
    </div>
    <label className="field">About a task (optional)<select name="task_id" defaultValue={alarm?.task?.id ?? ""}>
      <option value="">No task</option>
      {options.map((task) => <option key={task.id} value={task.id}>{task.name}</option>)}
    </select></label>
    {error("task_id") && <small className="field-error">{error("task_id")}</small>}
    <label className="field">Note<textarea name="note" rows={2} maxLength={500} defaultValue={alarm?.note ?? ""} /></label>
    <label className="checkbox-row"><input type="checkbox" name="email" defaultChecked={alarm?.email ?? false} /> Also email me when it rings</label>
    <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={alarm?.active ?? true} /> On</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}><Save size={16} aria-hidden="true" /> {pending ? "Saving…" : alarm ? "Save alarm" : "Add alarm"}</Button></div>
  </form>;
}

/** Upload a spoken reminder or other clip for an alarm that already exists. */
export function AlarmSoundUpload({ alarm }: { alarm: Alarm }) {
  const [state, action, pending] = useActionState<AlarmState, FormData>(uploadAlarmSound.bind(null, alarm.id), {});
  return <form action={action} className="alarm-upload" key={state.stamp}>
    <label className="field">Your own sound (MP3, WAV, M4A or OGG, up to 3 MB)
      <input type="file" name="audio" accept=".mp3,.wav,.m4a,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/ogg" required />
    </label>
    {alarm.audio_name && <p className="muted">Now: {alarm.audio_name}. Uploading another replaces it.</p>}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions"><Button disabled={pending}><Upload size={16} aria-hidden="true" /> {pending ? "Uploading…" : "Upload sound"}</Button></div>
  </form>;
}
