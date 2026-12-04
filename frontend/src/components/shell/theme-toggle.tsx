"use client";

import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { themeCookie, type Theme } from "@/lib/theme";

const next: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const label: Record<Theme, string> = { system: "Theme: match device", light: "Theme: light", dark: "Theme: dark" };

/** Cycles system → light → dark. The choice is a preference cookie read by the root layout, so pages render in the right theme with no flash. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  function cycle() {
    const value = next[theme];
    setTheme(value);
    const root = document.documentElement;
    if (value === "system") delete root.dataset.theme; else root.dataset.theme = value;
    document.cookie = `${themeCookie}=${value}; path=/; max-age=31536000; samesite=lax`;
  }
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return <button type="button" className="icon-button theme-toggle" onClick={cycle} aria-label={`${label[theme]}. Change theme`} title={label[theme]}>
    <Icon size={18} />
  </button>;
}
