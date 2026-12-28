import "server-only";
import { notFound } from "@/platform/navigation";
import { ApiError, crmApi } from "./api";

export async function deliveryRecord<T>(path: string) {
  try {
    return (await crmApi<{ data: T }>(path)).data;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) notFound();
    throw error;
  }
}

export function recordId(value: string) {
  if (!/^[1-9]\d{0,14}$/.test(value)) notFound();
  return Number(value);
}
