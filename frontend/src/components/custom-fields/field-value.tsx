import { linkParts } from "@/lib/chat";
import { choices, isDay, type CustomFieldType } from "@/lib/custom-fields";
import { formatDay } from "@/lib/sales";
import type { Locale } from "@/lib/i18n";

/** One value as people read it: web addresses open, dates are spelled out, choices sit on one line. */
export function FieldValue({ type, value, locale = "en" }: { type: CustomFieldType; value: string; locale?: Locale }) {
  if (type === "multiselect") return choices(value).join(", ");
  if (type === "date" && isDay(value)) return formatDay(value, undefined, locale);
  return <span className="pre-line">{linkParts(value).map((part, index) => part.href
    ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a> : part.text)}</span>;
}
