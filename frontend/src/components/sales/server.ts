import "server-only";
import { notFound } from "next/navigation";
import { ApiError, crmApi } from "@/lib/api";
import type { Page } from "@/lib/crm";
import type { SalesDocument, SalesSummary } from "./types";

export function documentId(value: string) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number <= 0) notFound();
  return number;
}

export async function salesDetail(path: string) {
  try {
    return (await crmApi<{ data: SalesDocument }>(path)).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}

export async function salesListing(path: string, query: { kind?: string; status?: string; page?: string }, portal = false) {
  const kind = query.kind === "estimate" || query.kind === "invoice" ? query.kind : "";
  const status = query.status === "published" || query.status === "void" || (query.status === "draft" && !portal) ? query.status : "";
  const page = typeof query.page === "string" && /^\d{1,6}$/.test(query.page) ? String(Math.max(Number(query.page), 1)) : "1";
  const params = new URLSearchParams({ kind, status, page });
  const result = await crmApi<Page<SalesSummary>>(`${path}?${params}`);
  return { ...result, kind, status };
}
