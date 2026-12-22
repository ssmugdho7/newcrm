import Link from "next/link";
import { CircleHelp, LogOut } from "lucide-react";
import { Brand } from "@/components/brand";
import { PortalNav, type PortalLink } from "@/components/shell/portal-nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { crmApi, requireUser } from "@/lib/api";
import { I18nProvider } from "@/components/i18n-provider";
import { translatorFor } from "@/lib/i18n-dictionary";
import { signOut } from "@/lib/actions";
import { initials, portalCan } from "@/lib/crm";
import { currentTheme } from "@/lib/theme-server";
import { UploadTypesProvider } from "@/components/upload-types-context";
import { getUploadTypes } from "@/lib/upload-types-server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [user, theme, uploads] = await Promise.all([requireUser("customer"), currentTheme(), getUploadTypes()]);
  const locale = user.locale === "es" ? "es" : "en";
  const t = translatorFor(locale);
  const allowed: PortalLink[] = ["/portal", "/portal/files"];
  if (portalCan(user, "invoices") || portalCan(user, "estimates")) allowed.splice(1, 0, "/portal/documents");
  if (portalCan(user, "contracts") || portalCan(user, "proposals")) allowed.splice(allowed.indexOf("/portal/files"), 0, "/portal/agreements");
  if (portalCan(user, "support")) allowed.push("/portal/support");
  // The store tab shows while the online store is open and the contact may see invoices.
  if (portalCan(user, "invoices") && await crmApi("/public/store?summary=1", { authenticated: false }).then(() => true, () => false)) allowed.push("/portal/store");
  allowed.push("/portal/help");
  return <I18nProvider locale={locale}><div className="portal" lang={locale}>
    <header className="portal-header">
      <Link href="/portal" aria-label={t("Customer portal home")}><Brand /></Link>
      <PortalNav variant="header" allowed={allowed} />
      <div className="portal-header-actions">
        <Link className="icon-button portal-help-link" href="/portal/help" title={t("Help")} aria-label={t("Help")}><CircleHelp size={17} /></Link>
        <ThemeToggle initial={theme} />
        <Link className="portal-user" href="/portal/profile" title={t("Your profile")}><span className="avatar" aria-hidden="true">{initials(user.name)}</span><strong>{user.name}</strong></Link>
        <form action={signOut.bind(null, "customer")}>
          <button className="icon-button" title={t("Sign out")} aria-label={t("Sign out")}><LogOut size={17} /></button>
        </form>
      </div>
    </header>
    <main className="portal-main" id="main-content"><UploadTypesProvider value={uploads}>{children}</UploadTypesProvider></main>
    <PortalNav variant="tabbar" allowed={allowed} />
  </div></I18nProvider>;
}
