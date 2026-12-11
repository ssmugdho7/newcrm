import { RecordTagsPanel } from "./tags-panel";
import { crmApi } from "@/lib/api";
import { tagListOf, tagListPath, type TagRecord, type TagUse } from "@/lib/record-tags";

/** Staff tags on a record page. Renders nothing for someone who can't change them when there are none. */
export async function RecordTags({ type, id }: { type: TagRecord; id: number }) {
  const { data, meta } = await crmApi<{ data: string[]; meta: { editable: boolean } }>(`/record-tags/record?record_type=${type}&record_id=${id}`);
  if (!data.length && !meta.editable) return null;
  const used = meta.editable ? await crmApi<{ data: TagUse[] }>(`/record-tags?record_type=${tagListOf[type]}`).then((r) => r.data.map(({ tag }) => tag)).catch(() => []) : [];
  return <RecordTagsPanel type={type} id={id} tags={data} editable={meta.editable} used={used} listPath={tagListPath[type]} />;
}
