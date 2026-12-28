import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { SolarEquipmentForm, SolarSettingsForm, SolarUtilityForm } from "@/components/solar/settings-forms";
import { Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { SolarSettingsPage } from "@/lib/solar";

export const generateMetadata = translatedTitle("Solar settings");

export default async function SolarSettingsPage() {
  const t = await getT();
  await requirePermission("solar.manage");
  const { data } = await crmApi<{ data: SolarSettingsPage }>("/solar/settings");
  return <div className="solar-page">
    <Link className="back-link" href="/admin/solar"><ArrowLeft size={16} aria-hidden="true" /> {t("Solar")}</Link>
    <div className="page-heading"><div><h1>{t("Solar settings")}</h1><p>{t("The numbers behind every analysis, the equipment you sell and the utilities you work with.")}</p></div></div>
    <Panel className="lead-form">
      <h2>{t("Google roof data")}</h2>
      {data.google_enabled ? <p>{t("Connected. New analyses use Google's roof data when it has the address, and the quick estimate otherwise.")}</p>
        : <p>{t("Not connected. Analyses use the quick estimate until a Google key is added under")} <Link href="/admin/addons">{t("Add-ons and connections")}</Link>.</p>}
      <h2>{t("Public calculator")}</h2>
      <p>{data.settings.public_enabled ? t("On. Share this link, or put it on your website:") : t("Off. When it is on, customers get an estimate at:")} <a href={data.calculator_url} target="_blank" rel="noopener noreferrer">{data.calculator_url}</a>
        {t("(Spanish:")} <a href={`${data.calculator_url}?lang=es`} target="_blank" rel="noopener noreferrer">{`${data.calculator_url}?lang=es`}</a>)</p>
    </Panel>
    <Panel className="lead-form"><h2>{t("Numbers")}</h2><SolarSettingsForm settings={data.settings} numbers={data.numbers} /></Panel>
    <Panel className="lead-form">
      <h2>{t("Equipment")}</h2>
      {data.equipment.length ? <ul className="solar-list">{data.equipment.map((item) => <li key={item.id}><details>
        <summary><strong>{t(item.label)}</strong> <small className="muted">{item.kind}{item.watts ? ` · ${t("{watts} W", { watts: item.watts })}` : ""}{item.active ? "" : ` · ${t("not offered")}`}</small></summary>
        <SolarEquipmentForm item={item} /></details></li>)}</ul> : <p className="muted">{t("No equipment yet.")}</p>}
      <h3>{t("Add equipment")}</h3><SolarEquipmentForm />
    </Panel>
    <Panel className="lead-form">
      <h2>{t("Utilities")}</h2>
      {data.utilities.length ? <ul className="solar-list">{data.utilities.map((item) => <li key={item.id}><details>
        <summary><strong>{item.name}</strong> <small className="muted">{item.service_area ?? ""}{item.active ? "" : ` · ${t("hidden")}`}</small></summary>
        <SolarUtilityForm item={item} /></details></li>)}</ul> : <p className="muted">{t("No utilities yet.")}</p>}
      <h3>{t("Add a utility")}</h3><SolarUtilityForm />
    </Panel>
  </div>;
}
