import { FileDown } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { english, type T } from "@/lib/i18n";

/** A plain download link: the PDF is made on the server, so it works without JavaScript and on phones. */
export function PdfButton({ href, variant = "secondary", t = english }: { href: string; variant?: "primary" | "secondary"; t?: T }) {
  return <a className={`${buttonClass({ variant })} no-print`} href={href} download><FileDown size={16} aria-hidden="true" />{t("Download PDF")}</a>;
}
