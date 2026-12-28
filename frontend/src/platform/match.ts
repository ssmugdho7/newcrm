import type { Match, Params, Segment } from "./types";

type Part = { file: string; dir: string; parts: string[] };
type Route = { test: RegExp; names: string[]; segments: Part[]; weight: string };

const dirOf = (file: string) => file.slice(0, file.lastIndexOf("/"));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameOf = (part: string) => /^\[(\w+)\]$/.exec(part)?.[1];

/** The addresses of the files under src/app: `[id]` is any one part, `(name)` groups pages under a layout. */
export function routesOf(pageFiles: string[], layoutFiles: string[], root: string): Route[] {
  const layouts = new Set(layoutFiles);
  return pageFiles.map((page) => {
    const parts = dirOf(page).slice(root.length).split("/").filter(Boolean);
    const shown = parts.filter((part) => !part.startsWith("("));
    const pattern = shown.map((part) => (nameOf(part) ? "/([^/]+)" : `/${escape(part)}`)).join("");
    const segments = parts.map((_, index) => parts.slice(0, index + 1));
    const holders = [[], ...segments].flatMap((folders) => {
      const dir = [root, ...folders].join("/");
      return layouts.has(`${dir}/layout.tsx`) ? [{ file: `${dir}/layout.tsx`, dir, parts: folders }] : [];
    });
    return {
      test: new RegExp(`^${pattern || "/"}$`),
      names: shown.flatMap((part) => nameOf(part) ?? []),
      segments: [...holders, { file: page, dir: dirOf(page), parts }],
      // "/customers/new" goes before "/customers/[id]".
      weight: shown.map((part) => (nameOf(part) ? "1" : "0")).join(""),
    };
  }).sort((a, b) => (a.weight < b.weight ? -1 : a.weight > b.weight ? 1 : 0));
}

/** Finds the page of an address. */
export function matcher(pageFiles: string[], layoutFiles: string[], root: string) {
  const routes = routesOf(pageFiles, layoutFiles, root);
  return (pathname: string): Match | null => {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    for (const { test, names, segments } of routes) {
      const hit = test.exec(path);
      if (!hit) continue;
      // As in the address, not decoded: the pages put it back into an address or check its form.
      const params: Params = Object.fromEntries(names.map((name, index) => [name, hit[index + 1]]));
      return {
        params,
        segments: segments.map(({ file, dir, parts }, index): Segment => ({
          file, dir, key: `/${parts.map((part) => { const name = nameOf(part); return name ? params[name] : part; }).join("/")}${index < segments.length - 1 ? "/" : ""}`,
        })),
      };
    }
    return null;
  };
}
