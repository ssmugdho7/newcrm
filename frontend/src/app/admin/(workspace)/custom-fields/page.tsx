import { Panel } from "@/components/ui";
import { FieldRow, NewFieldForm } from "@/components/custom-fields/definitions";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";
import type { CustomFieldDefinition, CustomFieldRecord } from "@/lib/custom-fields";

export const generateMetadata = translatedTitle("Custom fields");

export default async function CustomFieldsPage() {
  const t = await getT();
  await requireAdmin();
  const { data, meta } = await crmApi<{ data: CustomFieldDefinition[]; meta: { records: Record<CustomFieldRecord, string>; portal_records: CustomFieldRecord[] } }>("/custom-fields");
  const groups = (Object.entries(meta.records) as [CustomFieldRecord, string][]).map(([type, label]) => ({ type, label, fields: data.filter((field) => field.record_type === type) })).filter(({ fields }) => fields.length);
  return <div className="delivery-stack">
    <div className="page-heading"><div><h1>{t("Custom fields")}</h1><p>{t("Extra details your team keeps on customers, projects, documents and staff. They show under “More details” on each record.")}</p></div></div>
    <Panel className="work-panel"><h2>{t("Add a field")}</h2><NewFieldForm records={meta.records} portalRecords={meta.portal_records} /></Panel>
    {groups.map(({ type, label, fields }) => <Panel className="work-panel" key={type} aria-labelledby={`fields-${type}`}><h2 id={`fields-${type}`}>{t(label)}</h2>
      <ul className="tax-rate-list">{fields.map((field) => <FieldRow key={field.id} field={field} portal={meta.portal_records.includes(type)} />)}</ul></Panel>)}
    {!groups.length && <Panel><div className="empty-state"><p>{t("No custom fields yet.")}</p></div></Panel>}
  </div>;
}
