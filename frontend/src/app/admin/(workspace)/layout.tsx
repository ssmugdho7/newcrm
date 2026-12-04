import { Brand } from "@/components/brand";
import { WorkspaceFrame } from "@/components/shell/workspace-frame";
import { crmApi, requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { initials } from "@/lib/crm";
import { currentTheme, sidebarCollapsed } from "@/lib/theme-server";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("staff");
  const [{ data: addons }, theme, collapsed] = await Promise.all([
    crmApi<{ data: { href: string; label: string }[] }>("/addons/navigation"),
    currentTheme(),
    sidebarCollapsed(),
  ]);
  return <WorkspaceFrame brand={<Brand />} theme={theme} initialCollapsed={collapsed} isAdmin={user.role === "admin"} permissions={user.permissions ?? []}
    addons={addons.map(({ href, label }) => ({ href, label }))}
    user={{ name: user.name, initials: initials(user.name), role: user.role === "admin" ? "Administrator" : "Staff" }}
    signOut={signOut.bind(null, "staff")}>
    {children}
  </WorkspaceFrame>;
}
