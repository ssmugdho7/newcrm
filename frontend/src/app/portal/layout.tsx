import Link from "next/link";
import { CircleHelp, LogOut } from "lucide-react";
import { Brand } from "@/components/brand";
import { PortalNav, type PortalLink } from "@/components/shell/portal-nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { initials, portalCan } from "@/lib/crm";
import { currentTheme } from "@/lib/theme-server";
import { UploadTypesProvider } from "@/components/upload-types-context";
import { getUploadTypes } from "@/lib/upload-types-server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [user, theme, uploads] = await Promise.all([requireUser("customer"), currentTheme(), getUploadTypes()]);
  const allowed: PortalLink[] = ["/portal", "/portal/files"];
  if (portalCan(user, "invoices") || portalCan(user, "estimates")) allowed.splice(1, 0, "/portal/documents");
  if (portalCan(user, "contracts") || portalCan(user, "proposals")) allowed.splice(allowed.indexOf("/portal/files"), 0, "/portal/agreements");
  if (portalCan(user, "support")) allowed.push("/portal/support");
  allowed.push("/portal/help");
  return <div className="portal">
    <header className="portal-header">
      <Link href="/portal" aria-label="Customer portal home"><Brand /></Link>
      <PortalNav variant="header" allowed={allowed} />
      <div className="portal-header-actions">
        <Link className="icon-button portal-help-link" href="/portal/help" title="Help" aria-label="Help"><CircleHelp size={17} /></Link>
        <ThemeToggle initial={theme} />
        <Link className="portal-user" href="/portal/profile" title="Your profile"><span className="avatar" aria-hidden="true">{initials(user.name)}</span><strong>{user.name}</strong></Link>
        <form action={signOut.bind(null, "customer")}>
          <button className="icon-button" title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
        </form>
      </div>
    </header>
    <main className="portal-main" id="main-content"><UploadTypesProvider value={uploads}>{children}</UploadTypesProvider></main>
    <PortalNav variant="tabbar" allowed={allowed} />
  </div>;
}
