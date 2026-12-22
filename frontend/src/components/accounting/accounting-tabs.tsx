import Link from "next/link";

const tabs = [
  { href: "/admin/accounting", label: "Chart of accounts" },
  { href: "/admin/accounting/bank", label: "Bank feeds" },
  { href: "/admin/accounting/journal", label: "Journal" },
  { href: "/admin/accounting/checks", label: "Checks" },
  { href: "/admin/accounting/reconcile", label: "Reconcile" },
  { href: "/admin/accounting/budgets", label: "Budgets" },
  { href: "/admin/accounting/reports", label: "Reports" },
  { href: "/admin/accounting/settings", label: "Settings" },
] as const;

export function AccountingTabs({ current }: { current: (typeof tabs)[number]["href"] }) {
  return <nav className="segmented scroll-x accounting-tabs" aria-label="Accounting">
    {tabs.map((tab) => <Link key={tab.href} href={tab.href} className={tab.href === current ? "active" : undefined} aria-current={tab.href === current ? "page" : undefined}>{tab.label}</Link>)}
  </nav>;
}
