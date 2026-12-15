import type { AlarmSound } from "@/lib/alarms";

/** Short tones made in the browser (or the alarm's own uploaded clip). Browsers may block sound until the page has been clicked once. */
export function playAlarmSound(sound: AlarmSound, alarmId?: number) {
  if (sound === "none" || typeof window === "undefined") return;
  if (sound === "custom") {
    // The alarm's own clip, streamed through the signed-in session. Falls back to the chime if it can't play.
    if (!alarmId) return playAlarmSound("chime");
    void new Audio(`/alarm-audio/${alarmId}`).play().catch(() => playAlarmSound("chime"));
    return;
  }
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  try {
    const audio = new Context();
    const notes: [number, number][] = sound === "chime" ? [[880, 0], [1175, 0.25], [1568, 0.5]]
      : sound === "bell" ? [[660, 0], [660, 0.6], [660, 1.2]]
      : [[1000, 0], [1000, 0.3], [1000, 0.6], [1000, 0.9]];
    for (const [frequency, start] of notes) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = sound === "beep" ? "square" : "sine";
      tone.frequency.value = frequency;
      const at = audio.currentTime + start;
      const length = sound === "bell" ? 0.55 : 0.22;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(sound === "beep" ? 0.08 : 0.25, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      tone.connect(gain).connect(audio.destination);
      tone.start(at);
      tone.stop(at + length + 0.05);
    }
    window.setTimeout(() => void audio.close(), 2500);
  } catch {
    // Sound is a nicety; the card still shows.
  }
}
