import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import { themeStyle } from "@/lib/appearance";
import { getAppearance } from "@/lib/appearance-server";
import { parseTheme, themeCookie } from "@/lib/theme";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f4f6fa" }, { media: "(prefers-color-scheme: dark)", color: "#0b111c" }],
};

export async function generateMetadata(): Promise<Metadata> {
  const { brand_name: brand, favicon_image: favicon } = await getAppearance();
  return {
    ...(favicon ? { icons: { icon: favicon, apple: favicon } } : {}),
    title: { default: `${brand} CRM`, template: `%s | ${brand} CRM` },
    description: `The ${brand} workspace and customer portal.`,
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [appearance, jar] = await Promise.all([getAppearance(), cookies()]);
  const theme = parseTheme(jar.get(themeCookie)?.value);
  return <html lang="en" style={themeStyle(appearance)} data-theme={theme === "system" ? undefined : theme}><body><a className="skip-link" href="#main-content"><span lang="en">Skip to content</span><span lang="es">Saltar al contenido</span></a>{children}</body></html>;
}
