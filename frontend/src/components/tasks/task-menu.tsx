"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { TaskCopyDialog } from "./task-dialogs";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { Menu } from "@/components/menu";
import { Button } from "@/components/ui";
import type { Task } from "@/lib/delivery";
import { deleteDeliveryRecord } from "@/lib/delivery-actions";
import { moveTask } from "@/lib/task-actions";

/** The legacy buttons of a task: mark it complete, copy it, print it, delete it. */
export function TaskMenu({ task, copyable }: { task: Pick<Task, "id" | "name" | "status" | "can_edit" | "can_move">; copyable: boolean }) {
  const t = useT();
  const [asking, setAsking] = useState<"copy" | "delete" | null>(null);
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  const done = task.status === "completed";
  return <>
    {task.can_move && <Button type="button" variant={done ? "secondary" : "primary"} disabled={busy} onClick={() => start(async () => setMessage((await moveTask(task.id, done ? "in_progress" : "completed")).message))}><Check size={16} aria-hidden="true" />{done ? t("Reopen task") : t("Mark complete")}</Button>}
    <Menu label={t("More")}>
      {copyable && <button type="button" className="menu-item" onClick={() => setAsking("copy")}>{t("Copy task")}</button>}
      <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print or save as PDF")}</button>
      {task.can_edit && <button type="button" className="menu-item danger-text" onClick={() => setAsking("delete")}>{t("Delete task")}</button>}
    </Menu>
    {message && <p className="notice error" role="alert">{t(message)}</p>}
    {asking === "copy" && <TaskCopyDialog task={task} onClose={() => setAsking(null)} />}
    {asking === "delete" && createPortal(<DeletePrompt title={t("Move this task to Trash?")} description={t("The task will disappear from staff and customer views until it is restored.")} action={deleteDeliveryRecord.bind(null, "tasks", task.id)} onClose={() => setAsking(null)} />, document.body)}
  </>;
}
