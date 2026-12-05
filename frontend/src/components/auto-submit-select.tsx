"use client";
import type { ComponentPropsWithoutRef } from "react";

/** A filter select that applies itself on change; the form's button still works without JavaScript. */
export function AutoSubmitSelect(props: ComponentPropsWithoutRef<"select">) {
  return <select {...props} onChange={(event) => { props.onChange?.(event); event.currentTarget.form?.requestSubmit(); }} />;
}
