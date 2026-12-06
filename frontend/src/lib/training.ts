/** Training manual types shared by staff and portal pages. Article bodies arrive already cleaned by the API. */

export type TrainingBook = {
  id: number; name: string; description: string | null; articles_count: number;
  /** Only for people who manage training. */
  everyone?: boolean; customer_visible?: boolean; members_count?: number;
};

export type TrainingArticle = {
  id: number; title: string; summary: string; book: { id: number; name: string }; updated_at: string | null;
  /** Only for people who manage training. */
  for_customers?: boolean; published?: boolean; views?: number; own_summary?: string | null;
  body?: string; created_at?: string | null;
};

export type TrainingIndex = { data: TrainingBook[]; results: TrainingArticle[] | null; can_manage: boolean };
export type TrainingBookDetail = { data: TrainingBook & { articles: TrainingArticle[]; members?: { id: number; name: string }[] }; can_manage: boolean };

export type TrainingActionState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

export const idPattern = /^\d{1,15}$/;
