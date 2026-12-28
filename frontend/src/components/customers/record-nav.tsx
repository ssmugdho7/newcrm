"use client";

import Link from "@/platform/link";
import { useEffect, useRef } from "react";

export type RecordTab = { id: string; label: string; count?: number };

/** The pages of one record: a list at the side as on the legacy page, a row that scrolls on a phone. */
export function RecordNav({ label, base, open, groups }: { label: string; base: string; open: string; groups: RecordTab[][] }) {
  const nav = useRef<HTMLElement>(null);
  // On a phone the open one may be out of sight at the end of the row.
  useEffect(() => {
    const row = nav.current, link = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && link && row.scrollWidth > row.clientWidth) row.scrollLeft = link.offsetLeft - row.clientWidth / 2 + link.offsetWidth / 2;
  }, [open]);
  const first = groups[0]?.[0]?.id;
  return <nav ref={nav} className="record-nav no-print" aria-label={label}>{groups.filter((group) => group.length).map((group) => <ul key={group[0].id}>{group.map((tab) => <li key={tab.id}>
    <Link href={tab.id === first ? base : `${base}?tab=${tab.id}`} scroll={false} aria-current={tab.id === open ? "page" : undefined}>{tab.label}{tab.count ? <span className="count">{tab.count}</span> : null}</Link></li>)}</ul>)}</nav>;
}
