import Link from "@/platform/link";
import { PhoneSettingsForm } from "@/components/phone/settings-form";
import { Panel } from "@/components/ui";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { PhoneSettings } from "@/lib/phone";

export const generateMetadata = translatedTitle("Phone settings");

export default async function PhoneSettingsPage() {
  const t = await getT();
  await requireAdmin();
  const { data } = await crmApi<{ data: PhoneSettings }>("/phone/settings");
  return <>
    <Link href="/admin/phone" className="back-link">{t("Back to phone and texts")}</Link>
    <div className="page-heading"><div><h1>{t("Phone settings")}</h1><p>{t("Who answers the business number, voicemail, recording, call results and automatic texts.")}</p></div></div>
    <Panel className="lead-form phone-connection">
      <h2>{t("Twilio connection")}</h2>
      {data.enabled ? <p>{t("Connected. Business number")} <strong>{data.number}</strong>.</p>
        : <p>{t("Not connected. Calling and texting stay off until an administrator connects Twilio under")} <Link href="/admin/addons">{t("Add-ons and connections")}</Link>.</p>}
      <p className="muted">{t("In Twilio, point the number's webhooks here (HTTP POST). This moves the number off the old CRM.")}</p>
      <dl className="phone-webhooks"><div><dt>{t("A message comes in")}</dt><dd><code>{data.webhooks.sms}</code></dd></div><div><dt>{t("A call comes in")}</dt><dd><code>{data.webhooks.voice}</code></dd></div></dl>
    </Panel>
    <PhoneSettingsForm settings={data} />
  </>;
}
