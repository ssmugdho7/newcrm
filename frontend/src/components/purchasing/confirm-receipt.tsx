"use client";
import { useActionState } from "react";
import { PackageCheck } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { confirmPurchaseOrder } from "@/lib/purchasing-actions";

export function ConfirmReceipt({ id, hash }: { id: number; hash: string }) {
  const [state, action, pending] = useActionState(confirmPurchaseOrder.bind(null, id, hash), {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  return <Panel><form action={action} className="form-stack">
    <h2>Confirm you received this order</h2>
    <label className="field">Your name<input name="name" required maxLength={120} autoComplete="name" />{state.fields?.name && <small className="field-error">{state.fields.name[0]}</small>}</label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div><Button variant="primary" disabled={pending}><PackageCheck size={16} aria-hidden="true" />{pending ? "Sending…" : "Confirm receipt"}</Button></div>
  </form></Panel>;
}
