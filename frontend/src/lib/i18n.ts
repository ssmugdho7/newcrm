import { es } from "./i18n-es";

/**
 * Screen language. English text is the key; Spanish comes from the dictionary in i18n-es.ts and
 * anything missing there shows in English. Placeholders look like {name}.
 */
export type Locale = "en" | "es";
export const localeNames: Record<Locale, string> = { en: "English", es: "Español" };
export type Vars = Record<string, string | number>;
export type T = ((text: string, vars?: Vars) => string) & { locale: Locale };

export function translate(locale: Locale, text: string, vars?: Vars): string {
  const template = locale === "es" ? es[text] ?? text : text;
  return vars ? template.replace(/\{(\w+)\}/g, (match, key: string) => key in vars ? String(vars[key]) : match) : template;
}

export function translator(locale: Locale): T {
  return Object.assign((text: string, vars?: Vars) => translate(locale, text, vars), { locale });
}

/** English for anything outside a translated area. */
export const english = translator("en");

/** Intl locale for dates and numbers. */
export const intlLocale = (locale: Locale) => locale === "es" ? "es-US" : "en-US";
