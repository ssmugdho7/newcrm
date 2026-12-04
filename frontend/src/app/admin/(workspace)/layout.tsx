import Link from "next/link";
import { LogOut } from "lucide-react";
import { IconButton } from "@/components/ui";
import { Brand } from "@/components/brand";
import { WorkspaceNav } from "@/components/workspace-nav";
import { crmApi, requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { initials } from "@/lib/crm";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("staff");
  const { data: addons } = await crmApi<{ data: { href: string; label: string }[] }>("/addons/navigation");
  return <div className="workspace">
    <aside className="sidebar">
      <Link href="/admin" aria-label="Smart Choice overview"><Brand /></Link>
      <WorkspaceNav isAdmin={user.role === "admin"} addons={addons} />
      <div className="sidebar-footer">
        <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
        <span className="sidebar-user"><strong>{user.name}</strong><small>{user.role === "admin" ? "Administrator" : "Staff"}</small></span>
        <form action={signOut.bind(null, "staff")}>
          <IconButton title="Sign out" aria-label="Sign out"><LogOut size={17} /></IconButton>
        </form>
      </div>
    </aside>
    <div className="workspace-body">
      <header className="topbar"><span>Staff workspace</span><span className="topbar-user">{user.name}</span></header>
      <main className="content" id="main-content">{children}</main>
    </div>
  </div>;
}
