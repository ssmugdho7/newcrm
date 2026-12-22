"use client";
import { useActionState, useState } from "react";
import { Car, CheckCircle2, MapPinned } from "lucide-react";
import { Button } from "@/components/ui";
import { postCrewUpdate, type FollowUpState } from "@/lib/follow-up-actions";
import { useT } from "@/components/i18n-provider";

const etaChoices = [10, 15, 20, 30, 45, 60, 90];

/** The "On my way", "Arrived" and "Job done" buttons on one visit. */
export function CrewUpdateButtons({ id, notifyClient, lastKind }: { id: number; notifyClient: boolean; lastKind: string | null }) {
  const t = useT();
  const [state, action, pending] = useActionState<FollowUpState, FormData>(postCrewUpdate.bind(null, id), {});
  const [open, setOpen] = useState<"on_the_way" | "finished" | null>(null);
  // Close the open form once its update has gone through.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.saved) setOpen(null);
  }
  const tells = notifyClient ? ` ${t("The customer gets an email.")}` : "";

  return <div className="crew-actions">
    {open === null && <div className="crew-buttons">
      <Button type="button" variant={lastKind === null ? "primary" : "secondary"} onClick={() => setOpen("on_the_way")}><Car size={16} aria-hidden="true" />{t("On my way")}</Button>
      <form action={action}><input type="hidden" name="kind" value="arrived" />
        <Button variant={lastKind === "on_the_way" ? "primary" : "secondary"} disabled={pending}><MapPinned size={16} aria-hidden="true" />{t("Arrived")}</Button></form>
      <Button type="button" variant={lastKind === "arrived" ? "primary" : "secondary"} onClick={() => setOpen("finished")}><CheckCircle2 size={16} aria-hidden="true" />{t("Job done")}</Button>
    </div>}
    {open === "on_the_way" && <form action={action} className="crew-form">
      <input type="hidden" name="kind" value="on_the_way" />
      <label className="field">{t("About how long until you get there?")}<select name="eta_minutes" defaultValue="20" required>
        {etaChoices.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? t("{minutes} minutes", { minutes }) : minutes === 60 ? t("1 hour") : t("1 hour 30 minutes")}</option>)}
      </select></label>
      <label className="field">{t("Note (optional)")}<input name="note" maxLength={500} placeholder={t("Stopping for materials first")} /></label>
      <small className="field-hint">{t("Your team sees this.{tells}", { tells })}</small>
      <div className="form-actions"><Button type="button" onClick={() => setOpen(null)}>{t("Cancel")}</Button><Button variant="primary" disabled={pending}>{t("Send")}</Button></div>
    </form>}
    {open === "finished" && <form action={action} className="crew-form">
      <input type="hidden" name="kind" value="finished" />
      <label className="field">{t("What got done? (optional)")}<textarea name="note" rows={2} maxLength={500} placeholder={t("Gutters installed, downspouts cleared")} /></label>
      <small className="field-hint">{t("This marks the visit completed.")}</small>
      <div className="form-actions"><Button type="button" onClick={() => setOpen(null)}>{t("Cancel")}</Button><Button variant="primary" disabled={pending}>{t("Mark done")}</Button></div>
    </form>}
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    {state.saved && !state.message && <p className="notice success" role="status">{t("Update sent.")}</p>}
  </div>;
}
