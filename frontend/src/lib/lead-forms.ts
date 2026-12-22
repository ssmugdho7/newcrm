export type LeadFormField = { name: string; required: boolean };
export type FieldOption = { name: string; label: string };
export type LeadFormRecord = {
  id: number;
  key: string;
  name: string;
  source: string;
  status: string;
  assigned_to: number | null;
  assigned_name: string | null;
  assignees?: { id: number; name: string }[];
  fields: LeadFormField[];
  submit_label: string;
  success_message: string;
  notify: boolean;
  allow_duplicates: boolean;
  is_active: boolean;
  submissions: number;
  updated_at: string | null;
  channel: LeadChannel;
  facebook_form_id: string | null;
};
export type LeadChannel = "web" | "facebook";
export type LeadFormsMeta = { fields: FieldOption[]; facebook: { configured: boolean; webhook_url: string } };
export type PublicLeadForm = { name: string; submit_label: string; fields: (LeadFormField & { label: string })[] };
export type LeadFormState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

export const formKeyPattern = /^[A-Za-z0-9]{8,64}$/;

export function formRecordId(value: string) {
  return /^\d{1,15}$/.test(value) ? Number(value) : null;
}

/** The public link for a form, the same /forms/wtl/{key} shape the legacy CRM used. */
export function formPath(key: string) {
  return `/forms/wtl/${key}`;
}
