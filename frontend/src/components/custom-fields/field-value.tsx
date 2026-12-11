import { linkParts } from "@/lib/chat";
import { choices, isDay, type CustomFieldType } from "@/lib/custom-fields";
import { formatDay } from "@/lib/sales";

/** One value as people read it: web addresses open, dates are spelled out, choices sit on one line. */
export function FieldValue({ type, value }: { type: CustomFieldType; value: string }) {
  if (type === "multiselect") return choices(value).join(", ");
  if (type === "date" && isDay(value)) return formatDay(value);
  return <span className="pre-line">{linkParts(value).map((part, index) => part.href
    ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a> : part.text)}</span>;
}
