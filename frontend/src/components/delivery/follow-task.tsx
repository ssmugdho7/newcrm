"use client";
import { useActionState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui";
import { setFollowing } from "@/lib/delivery-actions";

/** Follow or stop following a task; followers hear about comments and status changes in the bell. */
export function FollowTask({ taskId, following }: { taskId: number; following: boolean }) {
  const [state, action, pending] = useActionState(() => setFollowing(taskId, !following), {});
  return <form action={action} className="follow-task">
    <Button type="submit" size="compact" disabled={pending}>
      {following ? <><BellOff size={15} aria-hidden="true" /> Stop following</> : <><Bell size={15} aria-hidden="true" /> Follow</>}
    </Button>
    {state.message && <p className={state.saved ? "muted" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
  </form>;
}
