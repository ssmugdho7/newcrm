"use client";

import Link from "@/platform/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { AlarmClock } from "lucide-react";
import { Button } from "@/components/ui";
import { answerAlarm } from "@/lib/alarm-actions";
import type { RingingAlarm } from "@/lib/alarms";
import { playAlarmSound } from "./sound";
import { useT } from "@/components/i18n-provider";

const ringKey = (alarm: RingingAlarm) => `${alarm.id}:${alarm.last_fired_at}`;

/**
 * Shows alarms that are ringing (sent with the bell feed every minute) as cards in the corner of
 * every staff page, with a sound the first time each ring is seen in this tab.
 */
export function AlarmRinger({ alarms }: { alarms: RingingAlarm[] }) {
  const t = useT();
  const [answered, setAnswered] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heard = useRef<Set<string>>(new Set());
  // Rendered into the page body: the header's blur would otherwise pin the cards inside it.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const showing = alarms.filter((alarm) => !answered.has(ringKey(alarm)));

  useEffect(() => {
    for (const alarm of showing) {
      const key = ringKey(alarm);
      if (heard.current.has(key)) continue;
      heard.current.add(key);
      playAlarmSound(alarm.sound, alarm.id);
    }
  }, [showing]);

  if (!showing.length || !mounted) return null;
  const answer = (alarm: RingingAlarm, snooze: number | null) => start(async () => {
    const ok = await answerAlarm(alarm.id, snooze);
    if (ok) {
      setFailed(null);
      setAnswered((current) => new Set(current).add(ringKey(alarm)));
    } else setFailed(ringKey(alarm));
  });

  return createPortal(<section className="alarm-ringer" aria-label={t("Alarms ringing")}>
    {showing.map((alarm) => <article key={ringKey(alarm)} className="alarm-card" role="alert">
      <span className="alarm-card-icon" aria-hidden="true"><AlarmClock size={20} /></span>
      <div className="alarm-card-text">
        <strong>{alarm.title}</strong>
        {alarm.note && <p>{alarm.note}</p>}
        {alarm.task && <Link href={`/admin/tasks/${alarm.task.id}`}>{t("Open task: {name}", { name: alarm.task.name })}</Link>}
        {failed === ringKey(alarm) && <small className="field-error">{t("That didn't go through. Try again.")}</small>}
      </div>
      <div className="alarm-card-actions">
        <Button type="button" size="compact" disabled={pending} onClick={() => answer(alarm, 10)}>{t("Snooze 10 min")}</Button>
        <Button type="button" size="compact" variant="primary" disabled={pending} onClick={() => answer(alarm, null)}>{t("Dismiss")}</Button>
      </div>
    </article>)}
  </section>, document.body);
}
