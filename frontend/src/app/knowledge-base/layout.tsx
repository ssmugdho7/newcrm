import Link from "@/platform/link";
import { Brand } from "@/components/brand";
import { buttonClass } from "@/components/ui";

/** The public help center: no sign-in needed, like the legacy CRM's knowledge base. */
export default function PublicKnowledgeBaseLayout({ children }: { children: React.ReactNode }) {
  return <div className="portal">
    <header className="portal-header">
      <Link href="/knowledge-base" aria-label="Help center home"><Brand /></Link>
      <div className="portal-header-actions"><Link href="/sign-in" className={buttonClass({ size: "compact" })}>Customer sign in</Link></div>
    </header>
    <main className="portal-main kb-main" id="main-content">{children}</main>
  </div>;
}
