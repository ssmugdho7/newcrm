import { CustomFieldsPanel } from "./panel";
import { FieldValue } from "./field-value";
import { Panel } from "@/components/ui";
import { crmApi } from "@/lib/api";
import { english, type T } from "@/lib/i18n";
import type { CustomFieldRecord, CustomFieldValue, PortalFieldValue } from "@/lib/custom-fields";

/** The extra fields on a record's staff page. Renders nothing when that kind of record has none. */
export async function CustomFields({ type, id }: { type: CustomFieldRecord; id: number }) {
  const { data, meta } = await crmApi<{ data: CustomFieldValue[]; meta: { editable: boolean } }>(`/custom-field-values?record_type=${type}&record_id=${id}`);
  if (!data.some((field) => field.filled) && !(meta.editable && data.length)) return null;
  return <CustomFieldsPanel type={type} id={id} fields={data} editable={meta.editable} />;
}

/** The fields marked for customers, on the customer's own page. */
export async function PortalCustomFields({ type, id, t = english }: { type: CustomFieldRecord; id: number; t?: T }) {
  const { data } = await crmApi<{ data: PortalFieldValue[] }>(`/portal/custom-fields?record_type=${type}&record_id=${id}`);
  if (!data.length) return null;
  return <Panel className="work-panel"><h2>{t("More details")}</h2>
    <dl className="custom-fields">{data.map((field) => <div key={field.id}><dt>{field.name}</dt><dd><FieldValue type={field.type} value={field.value} locale={t.locale} /></dd></div>)}</dl>
  </Panel>;
}
