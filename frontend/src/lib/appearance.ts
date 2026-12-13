import type { CSSProperties } from "react";

export const appearanceDefaults = {
  brand_name: "Smart Choice",
  brand_tagline: "Contractors USA",
  brand_layout: "two_lines",
  powered_by: "SmartChoice",
  powered_by_url: "https://justsmartchoice.com",
  staff_headline: "Manage your leads in one place",
  customer_headline: "See where your project stands",
  primary_color: "#245ba0",
  primary_text_color: "#ffffff",
  background_color: "#f2f5f9",
  surface_color: "#ffffff",
  text_color: "#16243a",
  foreground_alt: "",
};

type AppearanceFields = typeof appearanceDefaults;
export const appearanceSlots = ["background", "foreground", "logo", "logo_dark", "contract_logo", "favicon"] as const;
export type AppearanceSlot = (typeof appearanceSlots)[number];
export type Appearance = AppearanceFields & Record<`${AppearanceSlot}_image`, string | null>;
export type AppearanceState = {
  message?: string;
  saved?: boolean;
  fields?: Record<string, string[]>;
};
export const appearanceImageMaxBytes = 1536 * 1024;
export const appearanceImageTypes = ["image/jpeg", "image/png", "image/webp"];
export const appearanceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const appearanceColorPattern = /^#[0-9a-f]{6}$/i;
export const appearanceColorFields = [
  ["primary_color", "Primary color"],
  ["primary_text_color", "Primary button text"],
  ["background_color", "Page background"],
  ["surface_color", "Panel background"],
  ["text_color", "Text color"],
] as const;

/**
 * Appearance settings feed the design tokens through --brand-* inputs only.
 * globals.css derives every surface, border and status colour from them, so
 * the same settings drive light mode, and dark mode keeps the brand accent.
 */
export function themeStyle(appearance: Appearance): CSSProperties {
  return {
    "--brand-accent": appearance.primary_color,
    "--brand-accent-ink": appearance.primary_text_color,
    "--brand-page": appearance.background_color,
    "--brand-paper": appearance.surface_color,
    "--brand-ink": appearance.text_color,
    "--appearance-background": appearance.background_image ? `url("${appearance.background_image}")` : "none",
  } as CSSProperties;
}
