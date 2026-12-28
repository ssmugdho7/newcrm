import type { Direction } from "./list-view";

/** The Notes page: every note a person may read, in one list. What it offers, what the address can hold and what the API takes. */
export type NoteLabel = { id: number; key: string; name: string; color: string; active: boolean; system: boolean; /** Sources only: whether notes from here are about a record. */ records?: boolean };
type Person = { id: number; name: string };
export type NoteSetup = { sources: NoteLabel[]; types: NoteLabel[]; default_color: string; staff: Person[] };
export type NotePriority = keyof typeof notePriorities;
export type NoteRow = {
  id: number; title: string; named: boolean; source: Pick<NoteLabel, "key" | "name" | "color">; record_id: number | null; related: { name: string; url: string | null } | null;
  type: Pick<NoteLabel, "key" | "name" | "color">; body: string; html: string; priority: NotePriority; color: string; private: boolean; pinned: boolean;
  by: string | null; assigned_to: Person | null; files: Person[]; created_at: string; edited_at: string | null; link: string | null; can_edit: boolean; can_delete: boolean;
};

export const notePriorities = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" } as const;
/** The colors of the legacy form. */
const noteColors: { hex: string; name: string }[] = [
  { hex: "#00A651", name: "Green" }, { hex: "#007A3D", name: "Dark green" }, { hex: "#42B95A", name: "Light green" }, { hex: "#F96302", name: "Orange" }, { hex: "#FF7A00", name: "Bright orange" }, { hex: "#F5B400", name: "Yellow" },
  { hex: "#E59A00", name: "Amber" }, { hex: "#0077CC", name: "Blue" }, { hex: "#2CA8FF", name: "Light blue" }, { hex: "#005FAF", name: "Deep blue" }, { hex: "#555555", name: "Gray" }, { hex: "#111111", name: "Black" },
];
/** The colors to choose from: a color of the company's own, or one a note has already, comes first. */
export const colorChoices = (...own: string[]) => [...[...new Set(own)].filter((hex) => hex && !noteColors.some((known) => known.hex === hex)).map((hex) => ({ hex, name: "Own color" })), ...noteColors];
export const noteLink = /^[a-f0-9]{48}$/;

export const noteSorts = ["number", "title", "source", "note", "priority", "color", "type", "date"] as const;
export type NoteSort = (typeof noteSorts)[number];
export type NoteFilters = {
  q: string; source: string; type: string; priority: string; color: string; by: string; assigned: string; customer: string; from: string; to: string; sort?: NoteSort; dir?: Direction;
};
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const day = /^\d{4}-\d{2}-\d{2}$/, id = /^\d{1,15}$/, key = /^[a-z0-9_]{1,60}$/;

export function readNoteFilters(params: Params): NoteFilters {
  const pick = (name: string, valid: RegExp) => valid.test(one(params[name]).trim()) ? one(params[name]).trim() : "";
  const sort = noteSorts.find((name) => name === one(params.sort));
  const from = pick("from", day), to = pick("to", day);
  return {
    q: one(params.q).trim().slice(0, 100), source: pick("source", key), type: pick("type", key), priority: Object.hasOwn(notePriorities, one(params.priority)) ? one(params.priority) : "",
    color: pick("color", /^#[0-9a-fA-F]{6}$/), by: pick("by", id), assigned: pick("assigned", id), customer: pick("customer", id),
    // Dates the wrong way round still mean the days between them.
    ...(from && to && from > to ? { from: to, to: from } : { from, to }),
    ...(sort ? { sort, dir: one(params.dir) === "desc" ? "desc" as const : "asc" as const } : {}),
  };
}

/** The same filters as an address on this site. */
export const noteParams = (filters: Partial<NoteFilters>) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);

export function noteQuery({ sort, dir, ...rest }: NoteFilters) {
  const query = noteParams(rest);
  if (sort) { query.set("sort", sort); query.set("direction", dir ?? "asc"); }
  return query;
}

/** How many of the filters in the panel are on. The search box and the shortcuts show themselves. */
export const noteFiltersOn = (filters: NoteFilters) => [filters.source, filters.type, filters.priority, filters.color, filters.by, filters.assigned, filters.customer, filters.from || filters.to].filter(Boolean).length;
