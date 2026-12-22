/**
 * Screen language. English text is the key; Spanish comes from the dictionary in i18n-es.ts and
 * i18n-es-staff.ts, and anything missing there shows in English. Placeholders look like {name}.
 *
 * This file holds no wording, so browsers only download the Spanish when somebody reads in Spanish.
 */
export type Locale = "en" | "es";
export const localeNames: Record<Locale, string> = { en: "English", es: "Español" };
export type Vars = Record<string, string | number>;
export type Dictionary = Record<string, string>;
/** Nothing in, nothing out: an optional message can go straight through. */
type Translate = { (text: string, vars?: Vars): string; (text: string | undefined, vars?: Vars): string | undefined };
export type T = Translate & { locale: Locale };

/** A translator for one language. Texts missing from the dictionary come back as they are. */
export function translator(locale: Locale, dictionary: Dictionary = {}): T {
  const translate = (text?: string, vars?: Vars) => {
    if (text === undefined) return undefined;
    const template = Object.hasOwn(dictionary, text) ? dictionary[text] : text;
    return vars ? template.replace(/\{(\w+)\}/g, (match, key: string) => key in vars ? String(vars[key]) : match) : template;
  };
  return Object.assign(translate as Translate, { locale });
}

export const english = translator("en");

/** Intl locale for dates and numbers. */
export const intlLocale = (locale: Locale) => locale === "es" ? "es-US" : "en-US";
