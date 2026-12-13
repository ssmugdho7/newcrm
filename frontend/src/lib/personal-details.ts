/** A staff member's date of birth, family and social profiles (their own profile, or HR's team page). */
export type Child = { name: string | null; birth_date: string | null };
export type PersonalDetails = {
  revision: number; birth_date: string | null; marital_status: MaritalStatus | null; children: Child[];
  facebook_url: string | null; linkedin_url: string | null; instagram_url: string | null; updated_at: string | null;
};
export type MaritalStatus = "single" | "married" | "partner" | "divorced" | "separated" | "widowed";
export const maritalLabels: Record<MaritalStatus, string> = {
  single: "Single", married: "Married", partner: "Domestic partnership", divorced: "Divorced", separated: "Separated", widowed: "Widowed",
};
export const socialFields = [
  ["facebook_url", "Facebook", "https://www.facebook.com/yourname"],
  ["linkedin_url", "LinkedIn", "https://www.linkedin.com/in/yourname"],
  ["instagram_url", "Instagram", "https://www.instagram.com/yourname"],
] as const;
export const maxChildren = 12;
