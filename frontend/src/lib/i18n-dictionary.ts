import { es } from "./i18n-es";
import { esStaff } from "./i18n-es-staff";
import { english, translator, type Dictionary, type Locale, type T } from "./i18n";

/** All the Spanish wording. It is large: browser code loads this file only when it is needed (see i18n-provider.tsx). */
export const spanish: Dictionary = { ...esStaff, ...es };

const inSpanish = translator("es", spanish);

/** Translator for a language, for server code. */
export const translatorFor = (locale: Locale): T => locale === "es" ? inSpanish : english;
