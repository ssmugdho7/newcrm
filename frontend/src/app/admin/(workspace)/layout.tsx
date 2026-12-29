import { BrowserPhone } from "@/components/phone/browser-phone";
import { HelpChat } from "@/components/help/help-chat";
import { Voice } from "@/components/voice/voice";
import { I18nProvider } from "@/components/i18n-provider";
import { Brand } from "@/components/brand";
import { WorkspaceFrame } from "@/components/shell/workspace-frame";
import { TimerChip } from "@/components/delivery/task-work";
import { NotificationBell } from "@/components/follow-up/notification-bell";
import type { CrmNotice } from "@/lib/follow-up";
import type { RingingAlarm } from "@/lib/alarms";
import { requestTime, type TimeEntry } from "@/lib/work";
import { ViewerProvider } from "@/components/viewer-context";
import { ActivityTracker } from "@/components/views/activity-tracker";
import { crmApi, early, getT, requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { initials } from "@/lib/crm";
import { currentTheme, sidebarCollapsed } from "@/lib/theme-server";
import { UploadTypesProvider } from "@/components/upload-types-context";
import { getUploadTypes } from "@/lib/upload-types-server";

export default async function Layout({ children }: { children: React.ReactNode }) {
  // Right after signing in nobody knows yet who this is. These don't wait for the answer to that.
  early("/addons/navigation", "/timer", "/notifications", "/settings/upload-types");
  const t = await getT();
  const user = await requireUser("staff");
  const [{ data: addons, open = [] }, theme, collapsed, timer, notices, uploads] = await Promise.all([
    crmApi<{ data: { href: string; label: string }[]; open?: string[] }>("/addons/navigation"),
    currentTheme(),
    sidebarCollapsed(),
    crmApi<{ data: TimeEntry | null }>("/timer").then((result) => result.data).catch(() => null),
    crmApi<{ data: CrmNotice[]; unread: number; chat_unread?: number; alarms?: RingingAlarm[] }>("/notifications").catch(() => ({ data: [], unread: 0 })),
    getUploadTypes(),
  ]);
  const locale = user.locale === "es" ? "es" : "en";
  return <I18nProvider locale={locale}><WorkspaceFrame locale={locale} brand={<Brand />} timer={<><TimerChip key={timer?.id ?? 0} running={timer} /><NotificationBell initial={notices} now={requestTime()} /></>} theme={theme} initialCollapsed={collapsed} isAdmin={user.role === "admin"} permissions={user.permissions ?? []}
    addons={addons.map(({ href, label }) => ({ href, label }))}
    user={{ name: user.name, initials: initials(user.name), role: user.role === "admin" ? t("Administrator") : t("Staff") }}
    signOut={signOut.bind(null, "staff")}>
    <ActivityTracker />
    <ViewerProvider viewer={{ role: user.role, permissions: user.permissions ?? [] }}><UploadTypesProvider value={uploads}>{user.browser_phone ? <BrowserPhone>{children}</BrowserPhone> : children}</UploadTypesProvider></ViewerProvider>
    {open.includes("assistant") && <HelpChat userId={user.id} isAdmin={user.role === "admin"} />}
    {open.includes("voice") && <Voice locale={locale} isAdmin={user.role === "admin"} permissions={user.permissions ?? []} addons={addons.map(({ href, label }) => ({ href, label }))} />}
  </WorkspaceFrame></I18nProvider>;
}
