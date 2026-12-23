import "server-only";
import { fromLocalInput } from "./follow-up";

function text(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}
const optional = (data: FormData, name: string) => text(data, name) || null;

/** Dollar text ("12,500" or "12500.50") to cents; blank means no value. */
function cents(data: FormData, name: string): number | null | "invalid" {
  const raw = text(data, name).replace(/[$,\s]/g, "");
  if (!raw) return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw)) return "invalid";
  return Math.round(Number(raw) * 100);
}

/** The detail fields shared by the create and edit forms. */
export function leadDetails(data: FormData) {
  const value = cents(data, "value");
  return {
    body: {
      email: optional(data, "email"), phone: optional(data, "phone"), company: optional(data, "company"), title: optional(data, "title"),
      website: optional(data, "website"), address: optional(data, "address"), city: optional(data, "city"), state: optional(data, "state"),
      zip: optional(data, "zip"), country: optional(data, "country"), description: optional(data, "description"),
      value_cents: value === "invalid" ? null : value,
      tags: text(data, "tags").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20),
      is_public: data.get("is_public") === "on",
      language: optional(data, "language"),
      ...(data.get("contacted_today") === "on" ? { last_contacted_at: new Date().toISOString() } : data.has("last_contacted_at") ? { last_contacted_at: fromLocalInput(text(data, "last_contacted_at")) } : {}),
    },
    invalidValue: value === "invalid",
  };
}

