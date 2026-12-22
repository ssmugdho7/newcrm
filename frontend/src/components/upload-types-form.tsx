"use client";

import { useActionState } from "react";
import { Save } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { saveUploadTypes } from "@/lib/upload-types-actions";
import type { UploadTypes } from "@/lib/upload-types";
import { useT } from "@/components/i18n-provider";

export function UploadTypesForm({ upload }: { upload: UploadTypes }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveUploadTypes, {});
  const allowed = new Set(upload.types);
  return <form action={action} className="form-stack upload-types-form">
    {(upload.catalogue ?? []).map(({ group, types }) => <Panel key={group}>
      <fieldset className="upload-type-group">
        <legend>{t(group)}</legend>
        <div className="upload-type-options">
          {types.map((type) => <label key={type} className="checkbox-row">
            <input type="checkbox" name="types" value={type} defaultChecked={allowed.has(type)} /> .{type}
          </label>)}
        </div>
      </fieldset>
    </Panel>)}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}><Save size={16} aria-hidden="true" /> {pending ? t("Saving…") : t("Save file types")}</Button></div>
  </form>;
}
