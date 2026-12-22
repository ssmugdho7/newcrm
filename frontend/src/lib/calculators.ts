import { english, type T } from "./i18n";

/** Job estimating calculators. Pure maths, safe in the browser; nothing is sent to the API. */

export type CalculatorKey = "area" | "roofing" | "concrete" | "paint" | "drywall";
export type Field = { name: string; label: string; unit?: string; placeholder?: string; initial?: string; max: number; whole?: boolean; optional?: boolean };
/** The headline and details are in the reader's language. The line goes on the customer's document, so it stays in English. */
export type CalcResult = { quantity: number; unit: string; headline: string; details: string[]; line: string };
export type Calculator = { key: CalculatorKey; title: string; blurb: string; fields: Field[]; compute: (values: Record<string, number>, t: T) => CalcResult | string };

const round2 = (value: number) => Math.round(value * 100) / 100;
const fmt = (value: number) => round2(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
const waste = (percent: number) => 1 + percent / 100;

/** Reads a typed number: commas allowed, at most two decimals, within the field's range. */
export function readNumber(raw: string, field: Field, t: T = english): number | string | null {
  const text = raw.replaceAll(",", "").trim();
  if (text === "") return field.optional ? null : t("Enter {field}.", { field: t(field.label).toLowerCase() });
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return t(field.whole ? "{field} must be a number." : "{field} must be a number like 12 or 12.5.", { field: t(field.label) });
  const value = Number(text);
  if (field.whole && !Number.isInteger(value)) return t("{field} must be a whole number.", { field: t(field.label) });
  if (value > field.max) return t("{field} can be up to {max}.", { field: t(field.label), max: fmt(field.max) });
  return value;
}

export const calculators: Calculator[] = [
  {
    key: "area", title: "Area", blurb: "Floor, deck or wall area from length and width, less openings, plus waste.",
    fields: [
      { name: "length", label: "Length", unit: "ft", max: 10000 },
      { name: "width", label: "Width", unit: "ft", max: 10000 },
      { name: "openings", label: "Openings to subtract", unit: "sq ft", initial: "0", max: 1000000 },
      { name: "waste", label: "Waste", unit: "%", initial: "10", max: 100 },
    ],
    compute: ({ length, width, openings, waste: extra }, t) => {
      const net = length * width - openings;
      if (net <= 0) return t("The openings are as large as the area.");
      const total = round2(net * waste(extra));
      return { quantity: total, unit: "sq ft", headline: t("{size} sq ft", { size: fmt(total) }),
        details: [t("{length} × {width} ft = {area} sq ft", { length: fmt(length), width: fmt(width), area: fmt(length * width) }), openings ? t("Less {openings} sq ft of openings = {net} sq ft", { openings: fmt(openings), net: fmt(net) }) : "", extra ? t("Plus {percent}% waste", { percent: fmt(extra) }) : ""].filter(Boolean),
        line: `Area: ${fmt(length)} × ${fmt(width)} ft${openings ? ` less ${fmt(openings)} sq ft` : ""}${extra ? `, incl. ${fmt(extra)}% waste` : ""} (sq ft)` };
    },
  },
  {
    key: "roofing", title: "Roofing", blurb: "Roof squares and shingle bundles from the footprint and the pitch.",
    fields: [
      { name: "footprint", label: "Roof footprint", unit: "sq ft", placeholder: "Length × width incl. overhangs", max: 1000000 },
      { name: "pitch", label: "Pitch (rise per 12 in)", unit: "/12", initial: "6", max: 24 },
      { name: "waste", label: "Waste", unit: "%", initial: "10", max: 100 },
    ],
    compute: ({ footprint, pitch, waste: extra }, t) => {
      const factor = Math.sqrt(1 + (pitch / 12) ** 2);
      const surface = footprint * factor * waste(extra);
      const squares = round2(surface / 100);
      const bundles = Math.ceil(squares * 3);
      return { quantity: squares, unit: "squares", headline: t("{count} squares", { count: fmt(squares) }),
        details: [t("Pitch {pitch}/12 adds {percent}% to the footprint", { pitch: fmt(pitch), percent: fmt((factor - 1) * 100) }), extra ? t("Plus {percent}% waste: {size} sq ft of roof", { percent: fmt(extra), size: fmt(surface) }) : t("{size} sq ft of roof", { size: fmt(surface) }), t("About {bundles} bundles of 3-tab or architectural shingles (3 per square)", { bundles })],
        line: `Roofing: ${fmt(footprint)} sq ft footprint at ${fmt(pitch)}/12${extra ? `, incl. ${fmt(extra)}% waste` : ""} (squares)` };
    },
  },
  {
    key: "concrete", title: "Concrete", blurb: "Cubic yards for a slab, footing or pad, and 80 lb bags for small pours.",
    fields: [
      { name: "length", label: "Length", unit: "ft", max: 10000 },
      { name: "width", label: "Width", unit: "ft", max: 10000 },
      { name: "thickness", label: "Thickness", unit: "in", initial: "4", max: 120 },
      { name: "waste", label: "Waste", unit: "%", initial: "5", max: 100 },
    ],
    compute: ({ length, width, thickness, waste: extra }, t) => {
      if (thickness <= 0) return t("Thickness must be more than 0.");
      const cubicFeet = length * width * (thickness / 12) * waste(extra);
      const yards = round2(cubicFeet / 27);
      return { quantity: yards, unit: "cu yd", headline: t("{size} cu yd", { size: fmt(yards) }),
        details: [t("{length} × {width} ft at {thickness} in = {volume} cu ft", { length: fmt(length), width: fmt(width), thickness: fmt(thickness), volume: fmt(length * width * thickness / 12) }), extra ? t("Plus {percent}% waste = {volume} cu ft", { percent: fmt(extra), volume: fmt(cubicFeet) }) : "", t("Or {bags} bags of 80 lb mix (0.6 cu ft each)", { bags: Math.ceil(cubicFeet / 0.6) })].filter(Boolean),
        line: `Concrete: ${fmt(length)} × ${fmt(width)} ft, ${fmt(thickness)} in thick${extra ? `, incl. ${fmt(extra)}% waste` : ""} (cu yd)` };
    },
  },
  {
    key: "paint", title: "Paint", blurb: "Gallons for a room's walls, less doors and windows.",
    fields: [
      { name: "perimeter", label: "Room perimeter", unit: "ft", placeholder: "Add up the wall lengths", max: 10000 },
      { name: "height", label: "Wall height", unit: "ft", initial: "8", max: 100 },
      { name: "doors", label: "Doors", initial: "1", max: 100, whole: true },
      { name: "windows", label: "Windows", initial: "2", max: 200, whole: true },
      { name: "coats", label: "Coats", initial: "2", max: 5, whole: true },
      { name: "coverage", label: "Coverage per gallon", unit: "sq ft", initial: "350", max: 1000 },
    ],
    compute: ({ perimeter, height, doors, windows, coats, coverage }, t) => {
      if (coverage <= 0 || coats <= 0) return t("Coats and coverage must be more than 0.");
      const wall = perimeter * height - doors * 21 - windows * 15;
      if (wall <= 0) return t("The doors and windows cover all the wall.");
      const gallons = Math.ceil((wall * coats) / coverage);
      return { quantity: gallons, unit: "gal", headline: t(gallons === 1 ? "{count} gallon" : "{count} gallons", { count: gallons }),
        details: [t("{size} sq ft of wall after {doors} doors (21 sq ft each) and {windows} windows (15 sq ft each)", { size: fmt(wall), doors, windows }), t(coats === 1 ? "{coats} coat at {coverage} sq ft per gallon = {gallons} gallons, rounded up" : "{coats} coats at {coverage} sq ft per gallon = {gallons} gallons, rounded up", { coats, coverage: fmt(coverage), gallons: fmt((wall * coats) / coverage) })],
        line: `Paint: ${fmt(wall)} sq ft of wall, ${coats} ${coats === 1 ? "coat" : "coats"} (gal)` };
    },
  },
  {
    key: "drywall", title: "Drywall", blurb: "Sheets for walls or ceilings, plus waste.",
    fields: [
      { name: "area", label: "Wall or ceiling area", unit: "sq ft", max: 1000000 },
      { name: "sheet", label: "Sheet length (4 ft wide)", unit: "ft", initial: "8", max: 16, whole: true },
      { name: "waste", label: "Waste", unit: "%", initial: "10", max: 100 },
    ],
    compute: ({ area, sheet, waste: extra }, t) => {
      if (sheet < 6) return t("Sheet length is usually 8, 10, 12 or 14 ft.");
      const sheets = Math.ceil((area * waste(extra)) / (4 * sheet));
      return { quantity: sheets, unit: "sheets", headline: t(sheets === 1 ? "{count} sheet" : "{count} sheets", { count: sheets }),
        details: [extra ? t("{size} sq ft plus {percent}% waste = {total} sq ft", { size: fmt(area), percent: fmt(extra), total: fmt(area * waste(extra)) }) : t("{size} sq ft", { size: fmt(area) }), t("Each 4 × {sheet} ft sheet covers {covers} sq ft", { sheet, covers: 4 * sheet })],
        line: `Drywall: ${fmt(area)} sq ft, 4 × ${sheet} ft sheets${extra ? `, incl. ${fmt(extra)}% waste` : ""} (sheets)` };
    },
  },
];
