"use client";
import { Printer } from "lucide-react";
import { Button } from "./ui";

export function PrintButton({ label = "Print or save PDF" }: { label?: string }) {
  return <Button type="button" onClick={() => window.print()} className="no-print"><Printer size={16} aria-hidden="true" />{label}</Button>;
}
