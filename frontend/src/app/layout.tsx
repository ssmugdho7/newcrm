import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import { themeStyle } from "@/lib/appearance";
import { getAppearance } from "@/lib/appearance-server";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { brand_name: brand } = await getAppearance();
  return {
    title: { default: `${brand} CRM`, template: `%s | ${brand} CRM` },
    description: `The ${brand} workspace and customer portal.`,
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const appearance = await getAppearance();
  return <html lang="en" style={themeStyle(appearance)}><body><a className="skip-link" href="#main-content">Skip to content</a>{children}</body></html>;
}
