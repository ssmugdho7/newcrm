"use client";

import { PageWaiting } from "@/components/shell/page-waiting";

/** Shown while a page is on its way. The header around it stays. */
export default function Loading() {
  return <PageWaiting />;
}
