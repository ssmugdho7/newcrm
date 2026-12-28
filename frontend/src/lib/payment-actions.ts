"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePortal } from "./api";

export type PayState = { message?: string; paid?: boolean; processing?: boolean };
type Target = { area: "link"; id: number; hash: string } | { area: "portal"; id: number };

const validTarget = (target: Target) => Number.isSafeInteger(target.id) && target.id > 0 && (target.area === "portal" || /^[A-Za-z0-9]{8,64}$/.test(target.hash));

/**
 * Sends the one-time card token from Square's card form to the API, which charges it.
 * Card numbers never reach this server; only the token does.
 */
export async function payInvoice(target: Target, choice: string, token: string, idempotencyKey: string): Promise<PayState> {
  if (!validTarget(target) || !["balance", "instalment"].includes(choice) || !/^[A-Za-z0-9:_-]{1,255}$/.test(token) || !/^[0-9a-f-]{36}$/i.test(idempotencyKey)) {
    return { message: "The payment could not be sent. Reload the page and try again." };
  }
  if (target.area === "portal") await requirePortal("invoices");
  const path = target.area === "portal" ? `/portal/documents/${target.id}/payment` : `/public/documents/invoice/${target.id}/${target.hash}/payment`;
  try {
    const { data } = await crmApi<{ data: { status: "paid" | "processing" } }>(path, {
      method: "POST", body: { choice, source_id: token, idempotency_key: idempotencyKey }, authenticated: target.area === "portal",
      timeoutMs: 25_000, // The card service can take a while; giving up early would leave a paid invoice looking unpaid.
    });
    revalidatePath(target.area === "portal" ? `/portal/documents/${target.id}` : `/invoice/${target.id}/${target.hash}`);
    return data.status === "paid" ? { paid: true, message: "Thank you. Your payment went through." }
      : { processing: true, message: "Your payment is processing. This page will show it once your bank confirms." };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "The card was declined. Try another card." };
    if (error instanceof ApiError && error.status === 409) return { message: "This invoice is already paid, or another payment is in progress. Reload the page to see the balance." };
    if (error instanceof ApiError && error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
    if (error instanceof ApiError && error.status === 502) return { message: "Card payments are unavailable right now. Your card was not charged." };
    return { message: "We could not confirm this payment. Before you try again, wait a few minutes and reload the page to see if it went through." };
  }
}
