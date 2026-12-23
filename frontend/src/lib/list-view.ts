/** What the big lists (contracts, estimates, invoices, payments) share: page sizes, and how each person left them. */
export const pageSizes = [10, 25, 50, 100, 500] as const;
export type Direction = "asc" | "desc";
export type ListMeta = { current_page: number; last_page: number; total: number };

/** Kept in a cookie per list, so the next visit looks the way this person left it. */
export type ListPrefs<Sort extends string = string> = { sort?: Sort; dir?: Direction; per?: number; columns?: string[] };
export const prefsCookie = (list: string) => `crm_list_${list}`;
export function readPrefs<Sort extends string>(raw: string | undefined, sorts: readonly Sort[]): ListPrefs<Sort> {
  try {
    const saved = JSON.parse(raw ? decodeURIComponent(raw) : "{}") as ListPrefs<Sort>;
    return {
      ...(sorts.includes(saved.sort as Sort) ? { sort: saved.sort, dir: saved.dir === "desc" ? "desc" : "asc" } : {}),
      ...(pageSizes.includes(saved.per as (typeof pageSizes)[number]) ? { per: saved.per } : {}),
      ...(Array.isArray(saved.columns) ? { columns: saved.columns.filter((name) => typeof name === "string" && /^[a-z_]{1,20}\d{0,10}$/.test(name)).slice(0, 80) } : {}),
    };
  } catch { return {}; }
}

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
export const readPage = (params: Params) => /^\d{1,6}$/.test(one(params.page)) ? Math.max(1, Number(one(params.page))) : 1;
export const readPer = (params: Params, prefs: ListPrefs) => pageSizes.find((size) => size === Number(one(params.per))) ?? prefs.per ?? 25;
