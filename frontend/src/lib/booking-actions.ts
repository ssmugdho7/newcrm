"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission, requireUser } from "./api";

export type BookingState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const whole = (form: FormData, name: string) => {
  const value = Number(text(form, name));
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

function failure(error: unknown, fallback = "That didn't save. Try again."): BookingState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 429) return { message: "Too many tries. Wait a minute and try again." };
    if (error.status === 403) return { message: "You can't change this." };
    if (error.status === 404) return { message: "This is no longer available." };
  }
  return { message: fallback };
}

/** A visitor books a time on the public booking page. No session is used. */
export async function submitBooking(_: BookingState, form: FormData): Promise<BookingState> {
  const body = {
    service_id: whole(form, "service_id"), staff_id: whole(form, "staff_id"), starts_at: text(form, "starts_at"),
    name: text(form, "name"), email: text(form, "email"), phone: text(form, "phone") || null,
    address: text(form, "address") || null, description: text(form, "description") || null, company_fax: text(form, "company_fax") || null,
  };
  if (!body.starts_at) return { message: "Choose a time.", fields: { starts_at: ["Choose a time."] } };
  let key: string | null;
  try {
    ({ data: { key } } = await crmApi<{ data: { message: string; key: string | null } }>("/public/booking", { method: "POST", body, authenticated: false }));
  } catch (error) {
    return failure(error, "Your booking could not be sent. Try again.");
  }
  if (!key) return { saved: true, message: "Thank you. Your request was sent." };
  redirect(`/booking/${key}?sent=1`);
}

/** The person who booked cancels from their private link. */
export async function cancelBooking(key: string, _: BookingState, form: FormData): Promise<BookingState> {
  if (!/^[A-Za-z0-9]{32,64}$/.test(key)) return { message: "This link is not valid." };
  try {
    await crmApi(`/public/bookings/${key}/cancel`, { method: "POST", body: { reason: text(form, "reason") || null }, authenticated: false });
  } catch (error) {
    return failure(error, "The booking could not be cancelled. Try again or call us.");
  }
  revalidatePath(`/booking/${key}`);
  return { saved: true, message: "Your booking is cancelled. We've let the team know." };
}

/** Staff confirm or decline an online booking. */
export async function decideBooking(id: number, _: BookingState, form: FormData): Promise<BookingState> {
  await requireUser("staff");
  const decision = text(form, "decision") === "decline" ? "decline" : "confirm";
  try {
    await crmApi(`/appointments/${id}/booking`, { method: "POST", body: { decision, note: text(form, "note") || null } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/calendar");
  return { saved: true, message: decision === "confirm" ? "Confirmed. We emailed the customer." : "Declined. We emailed the customer." };
}

export async function saveBookingSettings(_: BookingState, form: FormData): Promise<BookingState> {
  await requirePermission("appointments.manage");
  const blocked = text(form, "blocked_days").split(/[\s,]+/).filter(Boolean);
  try {
    await crmApi("/booking/settings", { method: "PUT", body: {
      is_enabled: form.get("is_enabled") === "on", intro: text(form, "intro") || null,
      days_ahead: whole(form, "days_ahead"), min_notice_hours: whole(form, "min_notice_hours"), blocked_days: blocked,
    } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/calendar/booking");
  return { saved: true, message: "Booking page settings saved." };
}

export async function saveBookingService(id: number | null, _: BookingState, form: FormData): Promise<BookingState> {
  await requirePermission("appointments.manage");
  const dollars = text(form, "price");
  const cents = dollars === "" ? null : Math.round(Number(dollars) * 100);
  if (cents !== null && (!Number.isFinite(cents) || cents < 0)) return { message: "Enter a price like 150 or 150.00, or leave it empty.", fields: { price: ["Enter a price like 150 or 150.00."] } };
  const body = {
    name: text(form, "name"), description: text(form, "description") || null,
    duration_minutes: whole(form, "duration_minutes"), buffer_before: whole(form, "buffer_before") ?? 0, buffer_after: whole(form, "buffer_after") ?? 0,
    price_cents: cents || null, is_active: form.get("is_active") === "on", sort_order: whole(form, "sort_order") ?? 0,
    staff_ids: form.getAll("staff_ids").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0),
  };
  try {
    await crmApi(id ? `/booking/services/${id}` : "/booking/services", { method: id ? "PUT" : "POST", body });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/calendar/booking");
  return { saved: true, message: id ? "Service saved." : "Service added." };
}

export async function deleteBookingService(id: number, _: BookingState, form: FormData): Promise<BookingState> {
  await requirePermission("appointments.manage");
  try {
    await crmApi(`/booking/services/${id}`, { method: "DELETE", body: { confirmation: text(form, "confirmation") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/calendar/booking");
  return { saved: true, message: "Service deleted." };
}

/** Save a week of hours for the company (no user) or one staff member. */
export async function saveBookingHours(userId: number | null, _: BookingState, form: FormData): Promise<BookingState> {
  await requirePermission("appointments.manage");
  const own = userId === null || form.get("own_hours") === "on";
  const days = own ? [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday, is_open: form.get(`open_${weekday}`) === "on", opens_at: text(form, `opens_${weekday}`) || "08:00", closes_at: text(form, `closes_${weekday}`) || "17:00",
  })) : [];
  try {
    await crmApi("/booking/hours", { method: "PUT", body: { user_id: userId, days } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/calendar/booking");
  return { saved: true, message: "Hours saved." };
}
