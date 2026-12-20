import Link from "next/link";
import { TelegramSettingsForm } from "@/components/telegram/settings-form";
import { Panel } from "@/components/ui";
import { crmApi, requireAdmin } from "@/lib/api";
import type { TelegramSettings } from "@/lib/telegram";

export const metadata = { title: "Telegram alerts" };

export default async function TelegramPage() {
  await requireAdmin();
  const { data } = await crmApi<{ data: TelegramSettings }>("/telegram/settings");
  return <>
    <div className="page-heading"><div><h1>Telegram alerts</h1><p>Short messages in Telegram when a lead comes in, an invoice goes out or a payment arrives.</p></div></div>
    <Panel className="lead-form">
      <h2>Telegram bot</h2>
      {data.configured ? <p>Connected. Alerts go out through your bot as soon as a chat and an event are saved.</p>
        : <p>Not connected. Alerts stay off until the bot token from @BotFather is added under <Link href="/admin/addons">Add-ons and connections</Link>. You can still choose the chats and events now.</p>}
    </Panel>
    <TelegramSettingsForm settings={data} />
  </>;
}
