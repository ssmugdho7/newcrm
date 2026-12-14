import Link from "next/link";
import { PhoneSettingsForm } from "@/components/phone/settings-form";
import { Panel } from "@/components/ui";
import { crmApi, requireAdmin } from "@/lib/api";
import type { PhoneSettings } from "@/lib/phone";

export const metadata = { title: "Phone settings" };

export default async function PhoneSettingsPage() {
  await requireAdmin();
  const { data } = await crmApi<{ data: PhoneSettings }>("/phone/settings");
  return <>
    <Link href="/admin/phone" className="back-link">Back to phone and texts</Link>
    <div className="page-heading"><div><h1>Phone settings</h1><p>Who answers the business number, voicemail, recording, call results and automatic texts.</p></div></div>
    <Panel className="lead-form phone-connection">
      <h2>Twilio connection</h2>
      {data.enabled ? <p>Connected. Business number <strong>{data.number}</strong>.</p>
        : <p>Not connected. Calling and texting stay off until <code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code> and <code>TWILIO_FROM</code> are set in the server settings. These are never typed here.</p>}
      <p className="muted">In Twilio, point the number&apos;s webhooks here (HTTP POST). This moves the number off the old CRM.</p>
      <dl className="phone-webhooks"><div><dt>A message comes in</dt><dd><code>{data.webhooks.sms}</code></dd></div><div><dt>A call comes in</dt><dd><code>{data.webhooks.voice}</code></dd></div></dl>
    </Panel>
    <PhoneSettingsForm settings={data} />
  </>;
}
