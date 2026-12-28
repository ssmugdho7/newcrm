import type { Metadata } from "@/platform/types";
import { PageLook } from "@/components/appearance/page-look";
import { themeStyle } from "@/lib/appearance";
import { getAppearance } from "@/lib/appearance-server";
import { currentTheme } from "@/lib/theme-server";

export const metadata: Metadata = {};

/** Around every page: the company's colors, icon and name, and the way past the menu for the keyboard. */
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [appearance, theme] = await Promise.all([getAppearance(), currentTheme()]);
  return <PageLook style={themeStyle(appearance)} theme={theme} site={`${appearance.brand_name} CRM`} icon={appearance.favicon_image}>
    <a className="skip-link" href="#main-content"><span lang="en">Skip to content</span><span lang="es">Saltar al contenido</span></a>{children}
  </PageLook>;
}
