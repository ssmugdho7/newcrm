import "server-only";
import { cache } from "@/platform/cache";
import { crmApi } from "./api";
import type { LeadCatalog } from "./leads";

export const leadCatalog = cache(async () => (await crmApi<{ data: LeadCatalog }>("/lead-catalog")).data);
