"use client";

/** Opens a closed section further down the page, scrolls to it and puts the cursor in its first box. */
export function OpenPanelLink({ target, className, children }: { target: string; className: string; children: React.ReactNode }) {
  return <a href={`#${target}`} className={className} onClick={(event) => {
    const section = document.getElementById(target);
    if (!(section instanceof HTMLDetailsElement)) return;
    event.preventDefault();
    section.open = true;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    section.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus({ preventScroll: true });
  }}>{children}</a>;
}
