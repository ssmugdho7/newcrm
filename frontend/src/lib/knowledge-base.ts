/** Knowledge base types shared by staff, portal and public pages. Article bodies arrive already cleaned by the API. */

export type KbGroup = {
  id: number; name: string; slug: string; description: string | null; color: string | null;
  active: boolean; position: number; articles_count: number;
};

export type KbArticle = {
  id: number; subject: string; slug: string; excerpt: string;
  group: { id: number; name: string; color: string | null };
  active: boolean; staff_only: boolean; public: boolean; views: number; updated_at: string | null;
  body?: string; created_at?: string | null;
};

export type KbList = { data: KbArticle[]; groups: KbGroup[]; meta: { current_page: number; last_page: number; total: number } };

export type PublicKbGroup = { name: string; slug: string; description: string | null; color: string | null; articles_count: number; articles?: { subject: string; slug: string }[] };
export type PublicKbArticle = {
  subject: string; slug: string; excerpt: string; group: { name: string; slug: string; color: string | null };
  body?: string; updated_at?: string | null; related?: { subject: string; slug: string }[];
};
export type PublicKbIndex = {
  groups: PublicKbGroup[]; group?: PublicKbGroup | null; articles?: PublicKbArticle[];
  meta?: { current_page: number; last_page: number; total: number };
};

export type KbActionState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

/** Slugs as the legacy CRM made them (also the API's route pattern). */
export const kbSlugPattern = /^[A-Za-z0-9-]{1,191}$/;

/** A safe CSS color for a group swatch, or none. */
export function groupColor(color: string | null | undefined) {
  return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : undefined;
}
