import Link from "@/platform/link";
import { ArrowLeft, CircleHelp, Eye, LogOut } from "lucide-react";
import { Brand } from "@/components/brand";
import { PortalNav, type PortalLink } from "@/components/shell/portal-nav";
import { Button } from "@/components/ui";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { early, requireUser } from "@/lib/api";
import { I18nProvider } from "@/components/i18n-provider";
import { translatorFor } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { leavePortal } from "@/lib/customer-actions";
import { initials, portalCan } from "@/lib/crm";
import { currentTheme } from "@/lib/theme-server";
import { storeOpen } from "@/lib/store-server";
import { UploadTypesProvider } from "@/components/upload-types-context";
import { getUploadTypes } from "@/lib/upload-types-server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  early("/settings/upload-types");
  void storeOpen();
  const [user, theme, uploads] = await Promise.all([requireUser("customer"), currentTheme(), getUploadTypes()]);
  const locale = user.locale === "es" ? "es" : "en";
  const t = await translatorFor(locale);
  const allowed: PortalLink[] = ["/portal", "/portal/files"];
  if (portalCan(user, "invoices") || portalCan(user, "estimates")) allowed.splice(1, 0, "/portal/documents");
  if (portalCan(user, "contracts") || portalCan(user, "proposals")) allowed.splice(allowed.indexOf("/portal/files"), 0, "/portal/agreements");
  if (portalCan(user, "support")) allowed.push("/portal/support");
  // The store tab shows while the online store is open and the contact may see invoices.
  if (portalCan(user, "invoices") && await storeOpen()) allowed.push("/portal/store");
  allowed.push("/portal/help");
  return <I18nProvider locale={locale}><div className="portal" lang={locale}>
    {user.portal_visit && <div className="portal-visit" role="status"><Eye size={17} aria-hidden="true" /><span>{t("You see the portal as {name} does. You can look around, but nothing can be changed or signed.", { name: user.name })}</span>
      <form action={leavePortal}><Button size="compact"><ArrowLeft size={15} aria-hidden="true" />{t("Back to the CRM")}</Button></form></div>}
    <header className="portal-header">
      <Link href="/portal" aria-label={t("Customer portal home")}><Brand /></Link>
      <PortalNav variant="header" allowed={allowed} />
      <div className="portal-header-actions">
        <Link className="icon-button portal-help-link" href="/portal/help" title={t("Help")} aria-label={t("Help")}><CircleHelp size={17} /></Link>
        <ThemeToggle initial={theme} />
        <Link className="portal-user" href="/portal/profile" title={t("Your profile")}><span className="avatar" aria-hidden="true">{initials(user.name)}</span><strong>{user.name}</strong></Link>
        {!user.portal_visit && <form action={signOut.bind(null, "customer")}>
          <button className="icon-button" title={t("Sign out")} aria-label={t("Sign out")}><LogOut size={17} /></button>
        </form>}
      </div>
    </header>
    <main className="portal-main" id="main-content"><UploadTypesProvider value={uploads}>{children}</UploadTypesProvider></main>
    <PortalNav variant="tabbar" allowed={allowed} />
  </div></I18nProvider>;
}
