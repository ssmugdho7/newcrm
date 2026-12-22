"use client";
import { useActionState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui";
import { setFollowing } from "@/lib/delivery-actions";
import { useT } from "@/components/i18n-provider";

/** Follow or stop following a task; followers hear about comments and status changes in the bell. */
export function FollowTask({ taskId, following }: { taskId: number; following: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(() => setFollowing(taskId, !following), {});
  return <form action={action} className="follow-task">
    <Button type="submit" size="compact" disabled={pending}>
      {following ? <><BellOff size={15} aria-hidden="true" /> {t("Stop following")}</> : <><Bell size={15} aria-hidden="true" /> {t("Follow")}</>}
    </Button>
    {state.message && <p className={state.saved ? "muted" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
  </form>;
}
