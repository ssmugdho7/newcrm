import Link from "next/link";
import { LogOut } from "lucide-react";
import { Brand } from "@/components/brand";
import { PortalNav } from "@/components/shell/portal-nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { initials } from "@/lib/crm";
import { currentTheme } from "@/lib/theme-server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [user, theme] = await Promise.all([requireUser("customer"), currentTheme()]);
  return <div className="portal">
    <header className="portal-header">
      <Link href="/portal" aria-label="Customer portal home"><Brand /></Link>
      <PortalNav variant="header" />
      <div className="portal-header-actions">
        <ThemeToggle initial={theme} />
        <Link className="portal-user" href="/portal/profile" title="Your profile"><span className="avatar" aria-hidden="true">{initials(user.name)}</span><strong>{user.name}</strong></Link>
        <form action={signOut.bind(null, "customer")}>
          <button className="icon-button" title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
        </form>
      </div>
    </header>
    <main className="portal-main" id="main-content">{children}</main>
    <PortalNav variant="tabbar" />
  </div>;
}
