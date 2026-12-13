/** Job estimating calculators. Pure maths, safe in the browser; nothing is sent to the API. */

export type CalculatorKey = "area" | "roofing" | "concrete" | "paint" | "drywall";
export type Field = { name: string; label: string; unit?: string; placeholder?: string; initial?: string; max: number; whole?: boolean; optional?: boolean };
export type CalcResult = { quantity: number; unit: string; headline: string; details: string[]; line: string };
export type Calculator = { key: CalculatorKey; title: string; blurb: string; fields: Field[]; compute: (values: Record<string, number>) => CalcResult | string };

const round2 = (value: number) => Math.round(value * 100) / 100;
const fmt = (value: number) => round2(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
const waste = (percent: number) => 1 + percent / 100;

/** Reads a typed number: commas allowed, at most two decimals, within the field's range. */
export function readNumber(raw: string, field: Field): number | string | null {
  const text = raw.replaceAll(",", "").trim();
  if (text === "") return field.optional ? null : `Enter ${field.label.toLowerCase()}.`;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return `${field.label} must be a number${field.whole ? "" : " like 12 or 12.5"}.`;
  const value = Number(text);
  if (field.whole && !Number.isInteger(value)) return `${field.label} must be a whole number.`;
  if (value > field.max) return `${field.label} can be up to ${fmt(field.max)}.`;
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
    compute: ({ length, width, openings, waste: extra }) => {
      const net = length * width - openings;
      if (net <= 0) return "The openings are as large as the area.";
      const total = round2(net * waste(extra));
      return { quantity: total, unit: "sq ft", headline: `${fmt(total)} sq ft`,
        details: [`${fmt(length)} × ${fmt(width)} ft = ${fmt(length * width)} sq ft`, openings ? `Less ${fmt(openings)} sq ft of openings = ${fmt(net)} sq ft` : "", extra ? `Plus ${fmt(extra)}% waste` : ""].filter(Boolean),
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
    compute: ({ footprint, pitch, waste: extra }) => {
      const factor = Math.sqrt(1 + (pitch / 12) ** 2);
      const surface = footprint * factor * waste(extra);
      const squares = round2(surface / 100);
      const bundles = Math.ceil(squares * 3);
      return { quantity: squares, unit: "squares", headline: `${fmt(squares)} squares`,
        details: [`Pitch ${fmt(pitch)}/12 adds ${fmt((factor - 1) * 100)}% to the footprint`, extra ? `Plus ${fmt(extra)}% waste: ${fmt(surface)} sq ft of roof` : `${fmt(surface)} sq ft of roof`, `About ${bundles} bundles of 3-tab or architectural shingles (3 per square)`],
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
    compute: ({ length, width, thickness, waste: extra }) => {
      if (thickness <= 0) return "Thickness must be more than 0.";
      const cubicFeet = length * width * (thickness / 12) * waste(extra);
      const yards = round2(cubicFeet / 27);
      return { quantity: yards, unit: "cu yd", headline: `${fmt(yards)} cu yd`,
        details: [`${fmt(length)} × ${fmt(width)} ft at ${fmt(thickness)} in = ${fmt(length * width * thickness / 12)} cu ft`, extra ? `Plus ${fmt(extra)}% waste = ${fmt(cubicFeet)} cu ft` : "", `Or ${Math.ceil(cubicFeet / 0.6)} bags of 80 lb mix (0.6 cu ft each)`].filter(Boolean),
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
    compute: ({ perimeter, height, doors, windows, coats, coverage }) => {
      if (coverage <= 0 || coats <= 0) return "Coats and coverage must be more than 0.";
      const wall = perimeter * height - doors * 21 - windows * 15;
      if (wall <= 0) return "The doors and windows cover all the wall.";
      const gallons = Math.ceil((wall * coats) / coverage);
      return { quantity: gallons, unit: "gal", headline: `${gallons} ${gallons === 1 ? "gallon" : "gallons"}`,
        details: [`${fmt(wall)} sq ft of wall after ${doors} doors (21 sq ft each) and ${windows} windows (15 sq ft each)`, `${coats} ${coats === 1 ? "coat" : "coats"} at ${fmt(coverage)} sq ft per gallon = ${fmt((wall * coats) / coverage)} gallons, rounded up`],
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
    compute: ({ area, sheet, waste: extra }) => {
      if (sheet < 6) return "Sheet length is usually 8, 10, 12 or 14 ft.";
      const sheets = Math.ceil((area * waste(extra)) / (4 * sheet));
      return { quantity: sheets, unit: "sheets", headline: `${sheets} ${sheets === 1 ? "sheet" : "sheets"}`,
        details: [`${fmt(area)} sq ft${extra ? ` plus ${fmt(extra)}% waste = ${fmt(area * waste(extra))} sq ft` : ""}`, `Each 4 × ${sheet} ft sheet covers ${4 * sheet} sq ft`],
        line: `Drywall: ${fmt(area)} sq ft, 4 × ${sheet} ft sheets${extra ? `, incl. ${fmt(extra)}% waste` : ""} (sheets)` };
    },
  },
];
