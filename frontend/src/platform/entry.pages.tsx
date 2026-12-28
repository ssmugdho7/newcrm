import "server-only";
import type { ComponentType, ReactNode } from "react";
import { loadServerAction, renderToReadableStream } from "@vitejs/plugin-rsc/rsc";
import { doubts, forget, saving, takeChanged } from "./cache";
import * as rootLayout from "@/app/layout";
import { matcher } from "./match";
import { Missing, Redirect } from "./navigation";
import { Outlet } from "./router";
import { sectionOf } from "./section";
import type { ActionResult, Match, Metadata, Outcome, Pages, Params, Search } from "./types";

/**
 * The pages and layouts of src/app. Each one is loaded when it is first needed and works out in the browser what it
 * shows, with what Laravel answers. Nothing here runs on a server.
 */
type PageProps = { params: Promise<Params>; searchParams: Promise<Search>; children?: ReactNode };
type PageModule = { default: ComponentType<PageProps>; metadata?: Metadata; generateMetadata?: (props: PageProps) => Promise<Metadata> };

const pages = import.meta.glob<PageModule>("/src/app/**/page.tsx");
const layouts = import.meta.glob<PageModule>("/src/app/**/layout.tsx");
// Most actions are only named in forms and buttons, which are built apart from this. Naming them here takes them all along.
import.meta.glob("/src/**/*actions.ts");
const match = matcher(Object.keys(pages), Object.keys(layouts), "/src/app");
// Around every page, so it comes along with this file.
layouts["/src/app/layout.tsx"] = async () => rootLayout as PageModule;
const load = (file: string) => (pages[file] ?? layouts[file])();
/** The files with what is drawn in each part of the CRM (filled in by vite/pages.ts). They are fetched together with its pages, not after them. */
const drawn = JSON.parse("CRM_DRAWN") as Record<string, string[]>;
const loadAll = (file: string) => Promise.all([load(file), ...(drawn[sectionOf(file) ?? ""] ?? []).map((part) => import(/* @vite-ignore */ part) as Promise<unknown>)]);

const outcomeOf = (error: unknown): Outcome => error instanceof Redirect ? { kind: "redirect", to: error.to }
  : error instanceof Missing ? { kind: "missing" } : { kind: "failed", error };

function propsFor({ params }: Match, search: string): PageProps {
  const all: Search = {};
  for (const [name, value] of new URLSearchParams(search)) {
    const before = all[name];
    all[name] = before === undefined ? value : [...(Array.isArray(before) ? before : [before]), value];
  }
  return { params: Promise.resolve(params), searchParams: Promise.resolve(all) };
}

async function render(at: Match, level: number, search: string): Promise<Outcome> {
  const before = doubts.times;
  const outcome = await renderOnce(at, level, search);
  // The server didn't agree with who was thought to be signed in. That is known now.
  return doubts.times === before ? outcome : renderOnce(at, level, search);
}

async function renderOnce(at: Match, level: number, search: string): Promise<Outcome> {
  const { file } = at.segments[level];
  const [{ default: Part }] = await loadAll(file);
  const props = propsFor(at, search);
  // A redirect or a problem anywhere in it counts for all of it.
  let end: Outcome | null = null;
  const stream = renderToReadableStream(level < at.segments.length - 1 ? <Part {...props}><Outlet /></Part> : <Part {...props} />, {
    onError(error: unknown) { if (!end || end.kind === "failed") end = outcomeOf(error); return ""; },
  });
  const flight: Uint8Array[] = [];
  const reader = stream.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) flight.push(next.value);
  return end ?? { kind: "ready", flight };
}

async function metadata(at: Match, search: string): Promise<Metadata> {
  const page = await load(at.segments.at(-1)!.file);
  return page.generateMetadata ? page.generateMetadata(propsFor(at, search)).catch(() => ({})) : page.metadata ?? {};
}

/** Saves and other work a page asks for. One after the other, in the order people pressed. */
let line: Promise<unknown> = Promise.resolve();
function act(id: string, args: unknown[]): Promise<ActionResult> {
  const job = line.then(async (): Promise<ActionResult> => {
    takeChanged();
    forget();
    saving(true);
    const result: ActionResult = { changed: false };
    try {
      const action = await loadServerAction(id) as (...given: unknown[]) => Promise<unknown>;
      result.value = await action(...args);
    } catch (error) {
      if (error instanceof Redirect) result.to = error.to;
      else result.failed = { error };
    } finally {
      saving(false);
    }
    result.changed = takeChanged();
    forget();
    return result;
  });
  line = job;
  return job;
}

export default {
  match,
  preload: (at) => Promise.all(at.segments.map(({ file }) => loadAll(file))),
  render,
  metadata,
  act,
  forget,
} satisfies Pages;
