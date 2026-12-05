/** Announcement types. Messages arrive as HTML already cleaned by the API's allow-list. */

export type Announcement = {
  id: number; name: string; message: string; excerpt: string;
  /** The author's name, only when the announcement shows it. */
  author: string | null;
  dismissed: boolean; created_at: string | null;
  /** Administrator fields. */
  show_to_staff?: boolean; show_to_customers?: boolean; show_author?: boolean; author_name?: string | null; dismissals?: number; updated_at?: string | null;
};

export type AnnouncementActionState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

export function audienceLabel(item: Pick<Announcement, "show_to_staff" | "show_to_customers">) {
  if (item.show_to_staff && item.show_to_customers) return "Staff and customers";
  return item.show_to_customers ? "Customers" : "Staff";
}
