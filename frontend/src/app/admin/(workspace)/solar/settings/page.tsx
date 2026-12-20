import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SolarEquipmentForm, SolarSettingsForm, SolarUtilityForm } from "@/components/solar/settings-forms";
import { Panel } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import type { SolarSettingsPage } from "@/lib/solar";

export const metadata = { title: "Solar settings" };

export default async function SolarSettingsPage() {
  await requirePermission("solar.manage");
  const { data } = await crmApi<{ data: SolarSettingsPage }>("/solar/settings");
  return <div className="solar-page">
    <Link className="back-link" href="/admin/solar"><ArrowLeft size={16} aria-hidden="true" /> Solar</Link>
    <div className="page-heading"><div><h1>Solar settings</h1><p>The numbers behind every analysis, the equipment you sell and the utilities you work with.</p></div></div>
    <Panel className="lead-form">
      <h2>Google roof data</h2>
      {data.google_enabled ? <p>Connected. New analyses use Google&apos;s roof data when it has the address, and the quick estimate otherwise.</p>
        : <p>Not connected. Analyses use the quick estimate until <code>GOOGLE_SOLAR_API_KEY</code> is set in the server settings. The key is never typed here.</p>}
      <h2>Public calculator</h2>
      <p>{data.settings.public_enabled ? "On. Share this link, or put it on your website:" : "Off. When it is on, customers get an estimate at:"} <a href={data.calculator_url} target="_blank" rel="noopener noreferrer">{data.calculator_url}</a>
        {" "}(Spanish: <a href={`${data.calculator_url}?lang=es`} target="_blank" rel="noopener noreferrer">{`${data.calculator_url}?lang=es`}</a>)</p>
    </Panel>
    <Panel className="lead-form"><h2>Numbers</h2><SolarSettingsForm settings={data.settings} numbers={data.numbers} /></Panel>
    <Panel className="lead-form">
      <h2>Equipment</h2>
      {data.equipment.length ? <ul className="solar-list">{data.equipment.map((item) => <li key={item.id}><details>
        <summary><strong>{item.label}</strong> <small className="muted">{item.kind}{item.watts ? ` · ${item.watts} W` : ""}{item.active ? "" : " · not offered"}</small></summary>
        <SolarEquipmentForm item={item} /></details></li>)}</ul> : <p className="muted">No equipment yet.</p>}
      <h3>Add equipment</h3><SolarEquipmentForm />
    </Panel>
    <Panel className="lead-form">
      <h2>Utilities</h2>
      {data.utilities.length ? <ul className="solar-list">{data.utilities.map((item) => <li key={item.id}><details>
        <summary><strong>{item.name}</strong> <small className="muted">{item.service_area ?? ""}{item.active ? "" : " · hidden"}</small></summary>
        <SolarUtilityForm item={item} /></details></li>)}</ul> : <p className="muted">No utilities yet.</p>}
      <h3>Add a utility</h3><SolarUtilityForm />
    </Panel>
  </div>;
}
