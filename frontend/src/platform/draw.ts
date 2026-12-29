import "server-only";
import type { ReactNode } from "react";
import { renderToReadableStream } from "@vitejs/plugin-rsc/rsc";
import { doubts } from "./cache";
import { Missing, Redirect } from "./navigation";
import type { Outcome } from "./types";

const outcomeOf = (error: unknown): Outcome => error instanceof Redirect ? { kind: "redirect", to: error.to }
  : error instanceof Missing ? { kind: "missing" } : { kind: "failed", error };

async function drawOnce(node: ReactNode): Promise<Outcome> {
  // A redirect or a problem anywhere in it counts for all of it.
  let end: Outcome | null = null;
  const stream = renderToReadableStream(node, {
    onError(error: unknown) { if (!end || end.kind === "failed") end = outcomeOf(error); return ""; },
  });
  const flight: Uint8Array[] = [];
  const reader = stream.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) flight.push(next.value);
  return end ?? { kind: "ready", flight };
}

/** Works out what a page, a layout or a part of a page shows, to the end. */
export async function draw(node: ReactNode): Promise<Outcome> {
  const before = doubts.times;
  const outcome = await drawOnce(node);
  // The server didn't agree with who was thought to be signed in. That is known now.
  return doubts.times === before ? outcome : drawOnce(node);
}
