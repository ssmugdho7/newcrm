export type EmailLocale = "en" | "es";
export type EmailTemplateSummary = { key: string; label: string; group: string; description: string; customized: boolean; updated_at: string | null; locales?: EmailLocale[]; customized_es?: boolean };
export type EmailTemplate = EmailTemplateSummary & {
  locale: EmailLocale; subject: string; body: string; default_subject: string; default_body: string; fields: { name: string; description: string }[];
};
export type EmailPreview = { subject: string; greeting: string; before: string[]; after: string[]; has_button: boolean };

/** Template keys look like "invoice.sent". */
export const templateKey = (value: string) => (/^[a-z_]{2,20}\.[a-z_]{2,20}$/.test(value) ? value : null);

export const emailLocale = (value: string | undefined): EmailLocale => (value === "es" ? "es" : "en");
export const localeNames: Record<EmailLocale, string> = { en: "English", es: "Spanish" };
