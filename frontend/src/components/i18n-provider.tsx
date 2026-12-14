"use client";
import { createContext, useContext, useMemo } from "react";
import { english, translator, type Locale, type T } from "@/lib/i18n";

const LocaleContext = createContext<Locale>("en");

/** Gives client components the signed-in person's language; outside it everything is English. */
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useT(): T {
  const locale = useContext(LocaleContext);
  return useMemo(() => locale === "en" ? english : translator(locale), [locale]);
}
