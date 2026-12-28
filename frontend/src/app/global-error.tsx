"use client";

import "./globals.css";
import RootError from "./error";

/** When even the frame of every page fails. */
export default function GlobalError({ error }: { error: Error }) {
  return <html lang="en"><body><RootError error={error} /></body></html>;
}
