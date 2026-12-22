"use client";
import { Printer } from "lucide-react";
import { Button } from "./ui";
import { useT } from "./i18n-provider";

export function PrintButton({ label }: { label?: string }) {
  const t = useT();
  return <Button type="button" onClick={() => window.print()} className="no-print"><Printer size={16} aria-hidden="true" />{label ?? t("Print or save PDF")}</Button>;
}
