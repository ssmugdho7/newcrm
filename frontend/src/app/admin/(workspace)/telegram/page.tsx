import Link from "@/platform/link";
import { TelegramSettingsForm } from "@/components/telegram/settings-form";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { TelegramSettings } from "@/lib/telegram";

export const generateMetadata = translatedTitle("Telegram alerts");

export default async function TelegramPage() {
  const t = await getT();
  await requireAdmin();
  const { data } = await crmApi<{ data: TelegramSettings }>("/telegram/settings");
  return <>
    <div className="page-heading"><div><h1>{t("Telegram alerts")}</h1><p>{t("Short messages in Telegram when a lead comes in, an invoice goes out or a payment arrives.")}</p></div></div>
    <Panel className="lead-form">
      <h2>{t("Telegram bot")}</h2>
      {data.configured ? <p>{t("Connected. Alerts go out through your bot as soon as a chat and an event are saved.")}</p>
        : <p>{t("Not connected. Alerts stay off until the bot token from @BotFather is added under")} <Link href="/admin/addons">{t("Add-ons and connections")}</Link>{t(". You can still choose the chats and events now.")}</p>}
    </Panel>
    <TelegramSettingsForm settings={data} />
  </>;
}
