import "server-only";
import { notFound } from "@/platform/navigation";
import { ApiError, crmApi } from "./api";
import type { Expense } from "./finance";

/** One expense, or the page that says there is none. */
export async function readExpense(id: string): Promise<Expense> {
  if (!/^\d{1,15}$/.test(id)) notFound();
  return crmApi<{ data: Expense }>(`/expenses/${id}`).then((result) => result.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
}
