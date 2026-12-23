import { parseCents, parseSignedCents, previewTotals, type LineTax } from "./sales";

/** The priced lines as the API takes them. It works out every total itself. */
export type LineValues = {
  items: { description: string; details: string | null; unit: string | null; quantity: number; unit_cents: number; taxes: LineTax[]; optional?: boolean; selected?: boolean }[];
  discount_cents: number; discount_percent_bp: number; adjustment_cents: number; tax_basis_points: number;
};
type Problem = { message: string; fields?: Record<string, string[]> };

/** A line's taxes from the editor's hidden field; anything malformed is dropped and the API validates the rest. */
function parseLineTaxes(raw: string | undefined): { name: string; rate_milli: number }[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((tax): tax is { name: string; rate_milli: number } => typeof tax?.name === "string" && Number.isInteger(tax?.rate_milli)).slice(0, 3)
      .map((tax) => ({ name: tax.name.slice(0, 60), rate_milli: tax.rate_milli }));
  } catch { return []; }
}

/** Reads the line editor's boxes from a submitted form: the lines, or what has to be corrected. */
export function readLines(data: FormData): LineValues | Problem {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const column = (name: string) => data.getAll(name).map(String);
  const prices = column("price"), quantities = column("quantity"), descriptions = column("description"), details = column("details"), units = column("unit"), lineTaxes = column("line_taxes"), choices = column("line_choice");
  if ([descriptions, quantities, details, units, lineTaxes, choices].some((list) => list.length !== prices.length)) return { message: "Add at least one line item." };
  const cents = prices.map(parseCents);
  if (cents.some((value) => value === null)) return { message: "Enter a valid price for each item, like 1250 or 1250.50." };
  if (quantities.some((value) => !/^\d{1,6}(\.\d{1,2})?$/.test(value.trim()))) return { message: "Enter each quantity as a number with up to two decimals, like 2.5." };
  const items = cents.map((unit, index) => ({
    description: descriptions[index].trim(), details: details[index].trim() || null, unit: units[index].trim() || null, quantity: Number(quantities[index]), unit_cents: unit, taxes: parseLineTaxes(lineTaxes[index]),
    ...(choices[index] ? { optional: true, selected: choices[index] === "selected" } : {}),
  }));
  const percentDiscount = text("discount_type") === "percent";
  const discountText = text("discount");
  const discount = percentDiscount ? 0 : discountText ? parseCents(discountText) : 0;
  if (discount === null) return { message: "Enter the discount as an amount, like 250 or 250.00.", fields: { discount_cents: ["Enter an amount, like 250.00."] } };
  const discountPercent = percentDiscount && discountText ? Number(discountText) : 0;
  if (percentDiscount && (!/^\d{1,3}(\.\d{1,2})?$/.test(discountText || "0") || discountPercent > 100)) return { message: "Enter the discount as a percentage between 0 and 100, like 10.", fields: { discount_percent_bp: ["Enter a percentage between 0 and 100, like 10."] } };
  const hasLineTaxes = items.some((item) => item.taxes.length > 0);
  const taxText = hasLineTaxes ? "" : text("tax_rate");
  const taxRate = taxText ? Number(taxText) : 0;
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50 || !/^\d{1,2}(\.\d{1,2})?$/.test(taxText || "0")) return { message: "Enter a tax rate between 0 and 50%.", fields: { tax_basis_points: ["Enter a rate between 0 and 50, like 8.25."] } };
  const adjustment = parseSignedCents(text("adjustment"));
  if (adjustment === null) return { message: "Enter the adjustment as an amount, like 25 or −25.", fields: { adjustment_cents: ["Enter an amount, like 25.00 or −25.00."] } };
  return { items: items.map((item) => ({ ...item, unit_cents: item.unit_cents ?? 0 })), discount_cents: discount, discount_percent_bp: Math.round(discountPercent * 100), adjustment_cents: adjustment, tax_basis_points: Math.round(taxRate * 100) };
}

/** What the lines come to, as the form shows it. The API works it out again when they are saved. */
export function linesTotal(lines: LineValues) {
  const percent = lines.discount_percent_bp;
  const discount = percent ? Math.floor((previewTotals(lines.items, 0, 0).subtotal * percent + 5000) / 10000) : lines.discount_cents;
  return previewTotals(lines.items, discount, lines.tax_basis_points, lines.adjustment_cents);
}
