import Link from "next/link";
import { Blocks, Plug } from "lucide-react";
import { AddonCard } from "@/components/addons/addon-card";
import styles from "@/components/addons/addon-card.module.css";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, requireAdmin } from "@/lib/api";
import type { Addon } from "@/lib/addons";

export const metadata = { title: "Add-ons and integrations" };

export default async function AddonsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const { data } = await crmApi<{ data: Addon[] }>("/addons");
  const params = await searchParams;
  const view = params.view === "modules" ? "modules" : "integrations";
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const filter = typeof params.status === "string" ? params.status : "";
  const catalogue = view === "integrations" ? data.filter((addon) => addon.provider) : data;
  const visible = catalogue.filter((addon) => {
    if (filter === "installed" && !addon.installed) return false;
    if (filter === "available" && addon.installed) return false;
    if (filter === "setup" && (!addon.provider || addon.provider.configured)) return false;
    return !search || `${addon.name} ${addon.description}`.toLowerCase().includes(search.toLowerCase());
  });

  return <div className={styles.catalogue}>
    <div className="page-heading">
      <div><h1>Add-ons and integrations</h1><p>Install modules and connect the services they use.</p></div>
    </div>
    <nav className={styles.tabs} aria-label="Add-on views">
      <Link href="/admin/addons?view=integrations" aria-current={view === "integrations" ? "page" : undefined}
        className={buttonClass({ variant: view === "integrations" ? "primary" : "secondary" })}><Plug size={16} /> Integrations</Link>
      <Link href="/admin/addons?view=modules" aria-current={view === "modules" ? "page" : undefined}
        className={buttonClass({ variant: view === "modules" ? "primary" : "secondary" })}><Blocks size={16} /> Modules ({data.length})</Link>
    </nav>
    <Panel>
      <form action="/admin/addons" className="filter-bar">
        <input type="hidden" name="view" value={view} />
        <input type="search" name="q" placeholder={view === "modules" ? "Search modules" : "Search integrations"} aria-label="Search add-ons" defaultValue={search} maxLength={100} />
        <select name="status" aria-label="Filter by installation status" defaultValue={filter}>
          <option value="">All statuses</option><option value="installed">Installed</option><option value="available">Not installed</option>
          {view === "integrations" && <option value="setup">Needs setup</option>}
        </select>
        <Button>Apply filters</Button>
        {(search || filter) && <Link className={buttonClass({ variant: "ghost" })} href={`/admin/addons?view=${view}`}>Clear</Link>}
      </form>
    </Panel>
    {visible.length ? <section className={styles.grid} aria-label={view === "modules" ? "Modules" : "Integrations"}>
      {visible.map((addon) => <AddonCard key={addon.key} addon={addon} />)}
    </section> : <Panel className="empty-state"><h2>No matching add-ons</h2><p>Change the filters to see more results.</p></Panel>}
  </div>;
}
