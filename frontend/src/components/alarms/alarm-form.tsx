"use client";

import { useActionState, useState } from "react";
import { Music, Play, Save, Upload } from "lucide-react";
import { FileField } from "@/components/file-field";
import { Button } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { removeAlarmSound, saveAlarm, uploadAlarmSound, type AlarmState } from "@/lib/alarm-actions";
import { alarmSounds, alarmTimezones, weekdays, type Alarm, type AlarmSound } from "@/lib/alarms";
import { playAlarmSound } from "./sound";
import { DeleteDialog } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";

type TaskOption = { id: number; name: string };

export function AlarmForm({ alarm, tasks, onSaved }: { alarm?: Alarm; tasks: TaskOption[]; onSaved?: () => void }) {
  const t = useT();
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
      <label className="field">{t("What to remember")}<input name="title" required maxLength={160} defaultValue={alarm?.title} placeholder={t("Check the crew schedule")}
        aria-invalid={Boolean(error("title"))} /></label>
      <label className="field">{t("Time")}<input name="time" type="time" required defaultValue={alarm?.time ?? "09:00"} aria-invalid={Boolean(error("time"))} /></label>
    </div>
    {error("title") && <small className="field-error">{t(error("title"))}</small>}
    {error("time") && <small className="field-error">{t(error("time"))}</small>}
    <fieldset className="alarm-days" aria-describedby={error("days") ? `${prefix}-days-error` : undefined}>
      <legend>{t("Days")}</legend>
      {weekdays.map((item) => <label key={item.day} className="day-chip">
        <input type="checkbox" name="days" value={item.day} defaultChecked={days.has(item.day)} /><span aria-hidden="true">{t(item.short)}</span><span className="visually-hidden">{t(item.label)}</span>
      </label>)}
    </fieldset>
    {error("days") && <small id={`${prefix}-days-error`} className="field-error">{t(error("days"))}</small>}
    <div className="form-grid">
      <label className="field">{t("Time zone")}<select name="timezone" defaultValue={alarm?.timezone ?? "America/New_York"}>
        {alarmTimezones.map((zone) => <option key={zone.value} value={zone.value}>{t(zone.label)}</option>)}
        {alarm && !alarmTimezones.some((zone) => zone.value === alarm.timezone) && <option value={alarm.timezone}>{alarm.timezone}</option>}
      </select></label>
      <div className="alarm-sound">
        <label className="field">{t("Sound")}<select name="sound" value={sound} onChange={(event) => setSound(event.target.value as AlarmSound)}>
          {alarmSounds.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
          {alarm?.audio_name && <option value="custom">{t("Your own sound ({audio_name})", { audio_name: alarm.audio_name })}</option>}
        </select></label>
        <Button type="button" size="compact" onClick={() => playAlarmSound(sound, alarm?.id)} disabled={sound === "none"} aria-label={t("Play the sound")}><Play size={16} aria-hidden="true" /></Button>
      </div>
    </div>
    <label className="field">{t("About a task (optional)")}<select name="task_id" defaultValue={alarm?.task?.id ?? ""}>
      <option value="">{t("No task")}</option>
      {options.map((task) => <option key={task.id} value={task.id}>{task.name}</option>)}
    </select></label>
    {error("task_id") && <small className="field-error">{t(error("task_id"))}</small>}
    <label className="field">{t("Note")}<textarea name="note" rows={2} maxLength={500} defaultValue={alarm?.note ?? ""} /></label>
    <label className="checkbox-row"><input type="checkbox" name="email" defaultChecked={alarm?.email ?? false} /> {t("Also email me when it rings")}</label>
    <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={alarm?.active ?? true} /> {t("On")}</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}><Save size={16} aria-hidden="true" /> {pending ? t("Saving…") : alarm ? t("Save alarm") : t("Add alarm")}</Button></div>
  </form>;
}

/** Upload a spoken reminder or other clip for an alarm that already exists. */
export function AlarmSoundUpload({ alarm }: { alarm: Alarm }) {
  const t = useT();
  const [state, action, pending] = useActionState<AlarmState, FormData>(uploadAlarmSound.bind(null, alarm.id), {});
  return <form action={action} className="alarm-upload" key={state.stamp}>
    {alarm.audio_name && <div className="saved-picture">
      <span className="file-thumb" aria-hidden="true"><Music size={19} /></span>
      <span className="file-name"><strong>{alarm.audio_name}</strong><small>{t("In use now. Uploading another replaces it.")}</small></span>
      <DeleteDialog quiet label={t("Remove")} title={t("Remove this sound?")} description={t("The file is deleted. If the alarm plays it, the alarm goes back to a built-in sound.")}
        action={removeAlarmSound.bind(null, alarm.id)} submitLabel={t("Remove sound")} /></div>}
    <FileField name="audio" label={t("Your own sound (MP3, WAV, M4A or OGG, up to 3 MB)")} accept=".mp3,.wav,.m4a,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/ogg" required maxBytes={megabytes(3)} keep={!state.saved} />
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions"><Button disabled={pending}><Upload size={16} aria-hidden="true" /> {pending ? t("Uploading…") : t("Upload sound")}</Button></div>
  </form>;
}
