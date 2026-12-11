import { crmApi } from "@/lib/api";
import type { TagList, TagUse } from "@/lib/record-tags";

/** "Any tag" picker for a list's filter form. Hidden until something on that list has a tag. */
export async function TagFilter({ list, value }: { list: TagList; value: string }) {
  const tags = await crmApi<{ data: TagUse[] }>(`/record-tags?record_type=${list}`).then((r) => r.data).catch(() => []);
  if (!tags.length && !value) return null;
  const options = value && !tags.some(({ tag }) => tag === value) ? [{ tag: value, uses: 0 }, ...tags] : tags;
  return <label className="field compact-field"><span className="visually-hidden">Tag</span>
    <select name="tag" defaultValue={value}><option value="">Any tag</option>
      {options.map(({ tag, uses }) => <option key={tag} value={tag}>{tag}{uses ? ` (${uses})` : ""}</option>)}</select></label>;
}
