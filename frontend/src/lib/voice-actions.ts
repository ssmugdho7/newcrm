"use server";

import { crmApi, getT, requireUser } from "./api";
import type { Lead, Page } from "./crm";
import type { CustomerRow } from "./customer-list";
import type { ProjectRow } from "./project-list";

export type FoundRecord = { title: string; detail?: string; href: string };

/** "Find Martinez": customers, leads and projects this person can open. The API decides what that is. */
export async function findRecords(words: string): Promise<FoundRecord[]> {
  await requireUser("staff");
  const t = await getT();
  const q = words.trim().slice(0, 100);
  if (q.length < 2) return [];
  const query = new URLSearchParams({ q, per_page: "10" });
  // Someone without access to one of the lists still gets the others.
  const list = <Row>(path: string) => crmApi<Page<Row>>(`${path}?${query}`).then(({ data }) => data.slice(0, 4)).catch((): Row[] => []);
  const [customers, leads, projects] = await Promise.all([list<CustomerRow>("/customers"), list<Lead>("/leads"), list<ProjectRow>("/projects")]);
  const about = (kind: string, more?: string | null) => [t(kind), more].filter(Boolean).join(" · ");
  return [
    ...customers.map(({ id, name, phone }) => ({ title: name, detail: about("Customer", phone), href: `/admin/customers/${id}` })),
    ...leads.map(({ id, name, phone, city }) => ({ title: name, detail: about("Lead", phone ?? city), href: `/admin/leads/${id}` })),
    ...projects.map(({ id, name, customer_account }) => ({ title: name, detail: about("Project", customer_account?.name), href: `/admin/projects/${id}` })),
  ];
}
