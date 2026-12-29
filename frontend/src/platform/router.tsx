"use client";
import { Component, createContext, use, useContext, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { Moved, navigator } from "./engine";
import type { Match } from "./types";

/** One layout or page on the screen. */
export type Node = { key: string; dir: string; tree?: PromiseLike<ReactNode>; missing?: boolean; failed?: { error: unknown }; /** Still on its way: the placeholder of this file stands there. */ waiting?: string };
export type View = { match: Match; pathname: string; search: string; nodes: Node[]; /** Another number makes the page start afresh. */ turn: number };

export const ViewContext = createContext<View | null>(null);
const LevelContext = createContext(0);

const errorPages = import.meta.glob<{ default: ComponentType<{ error: Error }> }>("/src/app/**/error.tsx", { eager: true });
/** The closest error.tsx in this folder or above it. */
function errorPage(dir: string) {
  for (let at = dir; at.startsWith("/src/app"); at = at.slice(0, at.lastIndexOf("/"))) {
    const page = errorPages[`${at}/error.tsx`];
    if (page) return page.default;
  }
  return errorPages["/src/app/error.tsx"].default;
}

const waitingPages = import.meta.glob<{ default: ComponentType }>("/src/app/**/loading.tsx", { eager: true });
/** What stands in a layout while the page in it is on its way: the closest loading.tsx in the layout's folder or above it. */
export function waitingPage(dir: string): string | undefined {
  for (let at = dir; at.startsWith("/src/app"); at = at.slice(0, at.lastIndexOf("/"))) if (waitingPages[`${at}/loading.tsx`]) return `${at}/loading.tsx`;
}

/** A problem in one part stays in that part: the menu around it goes on working. */
class Boundary extends Component<{ dir: string; children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error: error ?? new Error("Unknown") });
  render() {
    if (!this.state.error || this.state.error instanceof Moved) return this.props.children;
    const Page = errorPage(this.props.dir);
    return <Page error={this.state.error as Error} />;
  }
}

function MissingPage() {
  return <main className="error-page" id="main-content"><h1>404</h1><p lang="en">This page could not be found.</p><p lang="es">No se encontró esta página.</p></main>;
}

function Part({ node }: { node: Node }) {
  if (node.failed) throw node.failed.error;
  if (node.missing) return <MissingPage />;
  return node.tree ? use(node.tree) : null;
}

/** What a template.tsx next to a layout puts around everything shown in that layout. */
const templates = import.meta.glob<{ default: ComponentType<{ children: ReactNode }> }>("/src/app/**/template.tsx", { eager: true });

/** Where a layout shows the layout or page inside it. */
export function Outlet() {
  const view = useContext(ViewContext);
  const level = useContext(LevelContext);
  const node = view?.nodes[level];
  if (!node) return null;
  const isPage = level === view.nodes.length - 1;
  const Waiting = node.waiting ? waitingPages[node.waiting].default : undefined;
  const part = Waiting ? <Waiting key={node.key} /> : <Boundary key={isPage ? `${node.key}#${view.turn}` : node.key} dir={node.dir}><Part node={node} /></Boundary>;
  const Template = level ? templates[`${view.nodes[level - 1].dir}/template.tsx`]?.default : undefined;
  return <LevelContext value={level + 1}>{Template ? <Template>{part}</Template> : part}</LevelContext>;
}

export const useRouter = () => navigator;

/** The path of the page on the screen. */
export function usePathname(): string {
  return useContext(ViewContext)?.pathname ?? location.pathname;
}

/** What stands behind the question mark, also when the page changed it itself (tabs do). */
export function useSearchParams(): URLSearchParams {
  const search = useSyncExternalStore(navigator.onAddress, () => location.search);
  return new URLSearchParams(search);
}
