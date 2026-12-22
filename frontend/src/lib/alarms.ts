import { english, type T } from "./i18n";

export type AlarmSound = "chime" | "bell" | "beep" | "none" | "custom";
export type Alarm = {
  id: number; title: string; note: string | null; time: string; days: number[]; timezone: string; sound: AlarmSound; audio_name: string | null;
  email: boolean; active: boolean; task: { id: number; name: string } | null; next_fire_at: string | null; last_fired_at: string | null; ringing: boolean;
};
export type RingingAlarm = { id: number; title: string; note: string | null; sound: AlarmSound; task: { id: number; name: string } | null; last_fired_at: string };

/** ISO weekday numbers, Monday first, as the API stores them. */
export const weekdays = [
  { day: 1, short: "Mon", label: "Monday" }, { day: 2, short: "Tue", label: "Tuesday" }, { day: 3, short: "Wed", label: "Wednesday" },
  { day: 4, short: "Thu", label: "Thursday" }, { day: 5, short: "Fri", label: "Friday" }, { day: 6, short: "Sat", label: "Saturday" }, { day: 7, short: "Sun", label: "Sunday" },
];
export const alarmSounds: { value: AlarmSound; label: string }[] = [
  { value: "chime", label: "Chime" }, { value: "bell", label: "Bell" }, { value: "beep", label: "Beep" }, { value: "none", label: "No sound" },
];
export const alarmTimezones = [
  { value: "America/New_York", label: "New York (Eastern)" }, { value: "America/Chicago", label: "Chicago (Central)" },
  { value: "America/Denver", label: "Denver (Mountain)" }, { value: "America/Phoenix", label: "Phoenix (Arizona)" },
  { value: "America/Los_Angeles", label: "Los Angeles (Pacific)" }, { value: "Asia/Dhaka", label: "Dhaka" }, { value: "UTC", label: "UTC" },
];

export function describeDays(days: number[], t: T = english) {
  const set = new Set(days);
  if (set.size === 7) return t("Every day");
  if (set.size === 5 && [1, 2, 3, 4, 5].every((day) => set.has(day))) return t("Weekdays");
  if (set.size === 2 && set.has(6) && set.has(7)) return t("Weekends");
  return weekdays.filter((item) => set.has(item.day)).map((item) => t(item.short)).join(", ");
}

export function clockLabel(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return time;
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

export function timezoneLabel(zone: string) {
  return alarmTimezones.find((item) => item.value === zone)?.label ?? zone;
}
