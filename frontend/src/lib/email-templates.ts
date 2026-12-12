export type EmailTemplateSummary = { key: string; label: string; group: string; description: string; customized: boolean; updated_at: string | null };
export type EmailTemplate = EmailTemplateSummary & {
  subject: string; body: string; default_subject: string; default_body: string; fields: { name: string; description: string }[];
};
export type EmailPreview = { subject: string; greeting: string; before: string[]; after: string[]; has_button: boolean };

/** Template keys look like "invoice.sent". */
export const templateKey = (value: string) => (/^[a-z_]{2,20}\.[a-z_]{2,20}$/.test(value) ? value : null);
