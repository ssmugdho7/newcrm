export type WorkLogEntry = {
  id: number; worked_on: string; title: string; description: string | null; minutes: number | null; category: string;
  user: { id: number; name: string }; can_change: boolean;
};
export type WorkLog = {
  data: WorkLogEntry[];
  meta: { from: string; to: string; user_id: number | null; minutes: number; categories: Record<string, string>; sees_everyone: boolean };
};
export const hours = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
