import { SettingsList } from "@/components/shell/settings-list";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { AddonLink } from "@/components/shell/nav";

export const generateMetadata = translatedTitle("Settings");

/** Every setting in one place. Each person sees only the ones they can open. */
export default async function SettingsPage() {
  const t = await getT();
  const user = await requireUser("staff");
  const { data: addons } = await crmApi<{ data: AddonLink[] }>("/addons/navigation");
  return <>
    <div className="page-heading"><div><h1>{t("Settings")}</h1><p>{t("Search for what you want to change, or pick it from the list.")}</p></div></div>
    <SettingsList access={{ isAdmin: user.role === "admin", permissions: user.permissions ?? [] }} addons={addons.map(({ href, label }) => ({ href, label }))} />
  </>;
}
