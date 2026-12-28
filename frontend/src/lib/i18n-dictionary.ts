import { es } from "./i18n-es";
import { esApi } from "./i18n-es-api";
import { esStaff } from "./i18n-es-staff";
import { translator, type Dictionary, type T } from "./i18n";

/** All the Spanish wording. It is large: browser code loads this file only when it is needed (i18n-provider.tsx and api.ts). */
export const spanish: Dictionary = { ...esApi, ...esStaff, ...es };

export const inSpanish: T = translator("es", spanish);
