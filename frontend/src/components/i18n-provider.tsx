"use client";
import { createContext, use, useContext, useEffect, useMemo } from "react";
import { english, translator, type Dictionary, type Locale, type T } from "@/lib/i18n";

const TranslatorContext = createContext<T>(english);

let wording: Promise<Dictionary> | undefined;
const loadSpanish = () => wording ??= import("@/lib/i18n-dictionary").then((module) => module.spanish);

/** Gives client components the signed-in person's language; outside it everything is English. */
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  // The page itself says its language too, for screen readers and the browser's offer to translate.
  useEffect(() => {
    document.documentElement.lang = locale;
    return () => { document.documentElement.lang = "en"; };
  }, [locale]);
  // One provider for both languages: switching keeps the page as it is, with its messages and half-filled forms.
  const dictionary = locale === "es" ? use(loadSpanish()) : null;
  const t = useMemo(() => dictionary ? translator("es", dictionary) : english, [dictionary]);
  return <TranslatorContext.Provider value={t}>{children}</TranslatorContext.Provider>;
}

export function useT(): T {
  return useContext(TranslatorContext);
}
