import Link from "@/platform/link";
import { Languages } from "lucide-react";
import { Brand } from "@/components/brand";
import { I18nProvider } from "@/components/i18n-provider";
import { localeNames, type Locale } from "@/lib/i18n";
import { translatorFor } from "@/lib/api";

export const pageLocale = (lang?: string): Locale => lang === "es" ? "es" : "en";

/** The frame of the public Solar pages: the brand, a language switch and the page in the chosen language. */
export async function SolarPublicShell({ locale, path, children }: { locale: Locale; path: string; children: React.ReactNode }) {
  const other: Locale = locale === "es" ? "en" : "es";
  const t = await translatorFor(locale);
  return <I18nProvider locale={locale}><div className="portal" lang={locale}>
    <header className="portal-header"><Brand />
      <Link className="button ghost compact" href={other === "es" ? `${path}?lang=es` : path} hrefLang={other} lang={other} aria-label={t("Switch to {language}", { language: localeNames[other] })}>
        <Languages size={16} aria-hidden="true" />{localeNames[other]}</Link></header>
    <main className="portal-main" id="main-content">{children}</main>
  </div></I18nProvider>;
}
