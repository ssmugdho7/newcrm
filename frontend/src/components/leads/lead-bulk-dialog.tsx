"use client";

import { createPortal } from "react-dom";
import { useT } from "@/components/i18n-provider";
import { ManagedField } from "@/components/lists/managed-field";
import { PeoplePicker } from "@/components/people-picker";
import { FormDialog } from "@/components/projects/form-dialog";
import type { StaffMember } from "@/lib/crm";
import { changeLeads } from "@/lib/lead-actions";
import type { LeadCatalog } from "@/lib/leads";
import { listChoices } from "@/lib/managed-lists";

type Props = { ids: number[]; catalog: LeadCatalog; staff: StaffMember[]; tags: string[]; onSaved?: () => void; onClose: () => void };

/** The legacy "Bulk actions" window: what is left empty stays as it is. */
export function LeadBulkDialog({ ids, catalog, staff, tags, onSaved, onClose }: Props) {
  const t = useT();
  const same = <option value="">{t("Leave as it is")}</option>;
  return createPortal(<FormDialog title={ids.length === 1 ? t("Change 1 lead") : t("Change {count} leads", { count: ids.length })} submit={t("Save changes")} onClose={onClose}
    action={async (state, data) => { const result = await changeLeads(ids, state, data); if (result.saved) onSaved?.(); return result; }}>
    <div className="form-grid">
      <ManagedField list="lead-statuses" label={t("Status")} name="status" first={same} options={listChoices(catalog.statuses)} />
      <ManagedField list="lead-sources" label={t("Source")} name="source" first={same} options={listChoices(catalog.sources)} />
      <label className="field">{t("Last contact")}<input type="datetime-local" name="last_contacted_at" /></label>
      <label className="field">{t("Who can see them")}<select name="visibility">{same}<option value="public">{t("Every staff member (public)")}</option><option value="private">{t("Only the people on them")}</option></select></label>
      <label className="field">{t("Junk")}<select name="junk">{same}<option value="yes">{t("Mark as junk")}</option><option value="no">{t("Not junk")}</option></select></label>
      <label className="field">{t("Add tags (comma separated)")}<input name="tags" maxLength={400} list="lead-tags" autoComplete="off" /><datalist id="lead-tags">{tags.map((tag) => <option key={tag} value={tag} />)}</datalist></label>
    </div>
    {staff.length > 0 && <PeoplePicker name="assignee_ids" legend={t("Assign to")} options={staff} hint={t("They take the place of whoever is on these leads now. Choose nobody to leave that as it is.")} />}
  </FormDialog>, document.body);
}
