import Link from "next/link";
import { Brand } from "@/components/brand";
import { Button, buttonClass } from "@/components/ui";
import { signOut } from "@/lib/actions";
import { requireUser } from "@/lib/api";

export default async function SupportLayout({ children }: { children: React.ReactNode }) {
  await requireUser("customer");
  return <div className="portal">
    <header className="portal-header"><Brand /><nav className="pager" aria-label="Customer navigation">
      <Link href="/portal" className={buttonClass({ variant: "ghost" })}>Portal home</Link>
      <form action={signOut.bind(null, "customer")}><Button>Sign out</Button></form>
    </nav></header>
    <main className="portal-main" id="main-content">{children}</main>
  </div>;
}
