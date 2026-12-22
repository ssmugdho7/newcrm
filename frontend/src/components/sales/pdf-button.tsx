import { FileDown } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { useT } from "#use-t";

/** A plain download link: the PDF is made on the server, so it works without JavaScript and on phones. */
export function PdfButton({ href, variant = "secondary" }: { href: string; variant?: "primary" | "secondary" }) {
  const t = useT();
  return <a className={`${buttonClass({ variant })} no-print`} href={href} download><FileDown size={16} aria-hidden="true" />{t("Download PDF")}</a>;
}
