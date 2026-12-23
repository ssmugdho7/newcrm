export type CustomFieldRecord = "lead" | "customer" | "contact" | "project" | "task" | "estimate" | "invoice" | "credit_note" | "contract" | "proposal" | "expense" | "ticket" | "staff";
export type CustomFieldType = "text" | "textarea" | "number" | "date" | "select" | "multiselect" | "link";
export type CustomFieldValue = {
  id: number; name: string; type: CustomFieldType; options: string[]; customer_visible: boolean; sensitive: boolean;
  filled: boolean; value: string | null; editable: boolean;
};
export type PortalFieldValue = Pick<CustomFieldValue, "id" | "name" | "type"> & { value: string };
export type CustomFieldDefinition = {
  id: number; record_type: CustomFieldRecord; name: string; type: CustomFieldType; options: string[]; position: number;
  customer_visible: boolean; sensitive: boolean; hidden: boolean; values_count: number;
};

export const fieldTypeLabels: Record<CustomFieldType, string> = {
  text: "Short text", textarea: "Long text", number: "Number", date: "Date", select: "Pick one", multiselect: "Pick several", link: "Link",
};

export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
/** A multiselect keeps one choice per line. */
export const choices = (value: string | null) => (value ? value.split("\n") : []);
