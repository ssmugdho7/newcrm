import type { ComponentPropsWithoutRef, ReactNode } from "react";

function classes(...values: (string | undefined | false)[]) {
  return values.filter(Boolean).join(" ");
}

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
type ButtonStyle = { variant?: ButtonVariant; size?: "normal" | "compact"; className?: string };
export function buttonClass({ variant = "secondary", size = "normal", className }: ButtonStyle = {}) {
  return classes("button", variant, size === "compact" && "compact", className);
}

export function Button({ variant, size, className, ...props }: ComponentPropsWithoutRef<"button"> & ButtonStyle) {
  return <button className={buttonClass({ variant, size, className })} {...props} />;
}

export function IconButton({ className, ...props }: ComponentPropsWithoutRef<"button">) {
  return <button className={classes("icon-button", className)} {...props} />;
}

export function Panel({ className, ...props }: ComponentPropsWithoutRef<"section">) {
  return <section className={classes("panel", className)} {...props} />;
}

export function DataTable({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={classes("table-scroll", className)} tabIndex={0} role="region" aria-label={label}>
    <table>{children}</table>
  </div>;
}
