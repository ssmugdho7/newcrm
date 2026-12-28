"use client";

import { useState } from "react";
import Link from "@/platform/link";
import { Search } from "lucide-react";
import { settingSections, type Access, type AddonLink } from "./nav";
import { useT } from "@/components/i18n-provider";

/** The Settings page: a search box over cards, matching names, descriptions and other words people use. */
export function SettingsList({ access, addons }: { access: Access; addons: AddonLink[] }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const sections = settingSections(access, addons, t).map((section) => ({
    ...section,
    links: section.links.filter((link) => {
      const text = `${section.title} ${link.label} ${link.description} ${link.keywords}`.toLowerCase();
      return words.every((word) => text.includes(word));
    }),
  })).filter((section) => section.links.length);
  const count = sections.reduce((sum, section) => sum + section.links.length, 0);

  return <div className="settings-page">
    <label className="search-field"><Search size={17} aria-hidden="true" />
      <input type="search" name="q" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Try “tax”, “logo” or “password”")} aria-label={t("Search settings")} autoComplete="off" maxLength={80} />
    </label>
    <p className="visually-hidden" role="status">{words.length ? count === 1 ? t("{count} setting found", { count }) : t("{count} settings found", { count }) : ""}</p>
    {sections.map((section) => <section key={section.title} aria-label={section.title}>
      <h2>{section.title}</h2>
      <ul className="settings-grid">{section.links.map(({ href, label, description, icon: Icon }) => <li key={href}>
        <Link href={href} className="panel settings-card"><span className="settings-icon"><Icon size={19} aria-hidden="true" /></span>
          <span><strong>{label}</strong><small>{description}</small></span></Link>
      </li>)}</ul>
    </section>)}
    {!sections.length && <p className="settings-empty">{t("No setting matches “{query}”. Try another word, or ask an administrator if you think it should be here.", { query: query.trim() })}</p>}
  </div>;
}
