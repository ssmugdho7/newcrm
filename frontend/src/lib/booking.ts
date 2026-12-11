export type BookingStaff = { id: number; name: string };
export type BookingServiceInfo = {
  id: number; name: string; description: string | null; duration_minutes: number; buffer_before: number; buffer_after: number; price_cents: number | null;
};
export type PublicBookingPage = { company: string; intro: string | null; time_zone: string; services: (BookingServiceInfo & { staff: BookingStaff[] })[] };
export type BookingDay = { date: string; slots: string[] };
export type PublicBooking = {
  title: string; starts_at: string; ends_at: string; status: "requested" | "scheduled" | "completed" | "cancelled";
  staff: string | null; location: string | null; name: string | null; company: string; can_cancel: boolean;
};
export type BookingHours = { weekday: number; is_open: boolean; opens_at: string; closes_at: string };
export type BookingSettings = {
  settings: { is_enabled: boolean; intro: string | null; days_ahead: number; min_notice_hours: number; blocked_days: string[] };
  services: (BookingServiceInfo & { is_active: boolean; sort_order: number; staff_ids: number[] })[];
  hours: { company: BookingHours[]; staff: Record<string, BookingHours[]> };
  staff: BookingStaff[];
};

export const weekdayNames = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function price(cents: number | null) {
  if (!cents) return "Free";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

export function minutes(total: number) {
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours && `${hours} hour${hours > 1 ? "s" : ""}`, rest && `${rest} minutes`].filter(Boolean).join(" ");
}
