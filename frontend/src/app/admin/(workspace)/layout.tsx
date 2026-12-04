import { Brand } from "@/components/brand";
import { WorkspaceFrame } from "@/components/shell/workspace-frame";
import { TimerChip } from "@/components/delivery/task-work";
import type { TimeEntry } from "@/lib/work";
import { crmApi, requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { initials } from "@/lib/crm";
import { currentTheme, sidebarCollapsed } from "@/lib/theme-server";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("staff");
  const [{ data: addons }, theme, collapsed, timer] = await Promise.all([
    crmApi<{ data: { href: string; label: string }[] }>("/addons/navigation"),
    currentTheme(),
    sidebarCollapsed(),
    crmApi<{ data: TimeEntry | null }>("/timer").then((result) => result.data).catch(() => null),
  ]);
  return <WorkspaceFrame brand={<Brand />} timer={<TimerChip key={timer?.id ?? 0} running={timer} />} theme={theme} initialCollapsed={collapsed} isAdmin={user.role === "admin"} permissions={user.permissions ?? []}
    addons={addons.map(({ href, label }) => ({ href, label }))}
    user={{ name: user.name, initials: initials(user.name), role: user.role === "admin" ? "Administrator" : "Staff" }}
    signOut={signOut.bind(null, "staff")}>
    {children}
  </WorkspaceFrame>;
}
