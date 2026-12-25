import { z } from "zod";
import { hasValidCheckDigit, investigationInputSchema } from "./input";
import type { RecallMatch, Tone } from "./views";

export const MAX_ROWS = 100;
export const CURRENCIES = ["USD", "GBP", "EUR", "PKR", "CAD", "AUD", "AED", "INR"] as const;

const money = z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().min(0, "Amounts can't be negative").max(1e9, "That amount is too large").optional());

export const stockRowSchema = z.object({
  name: investigationInputSchema.shape.productName,
  brand: investigationInputSchema.shape.brand,
  model: investigationInputSchema.shape.model,
  upc: investigationInputSchema.shape.upc,
  lot: investigationInputSchema.shape.lot,
  quantity: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int("Quantity must be a whole number").min(0).max(1e9).optional()),
  unitCost: money,
  unitPrice: money,
});
export type StockRow = z.infer<typeof stockRowSchema>;

export const createStockSchema = z.object({
  idempotencyKey: z.uuid(),
  name: z.string().trim().min(1, "Give the list a name").max(80),
  currency: z.enum(CURRENCIES),
  rows: z.array(stockRowSchema).min(1, "Add at least one product").max(MAX_ROWS, `A list holds up to ${MAX_ROWS} products`),
});

/** Enough to look a product up. A brand alone is not. */
export const canCheck = (r: { name?: string | null; model?: string | null; upc?: string | null }) => Boolean(r.name || r.model || r.upc);

export const STOCK_OUTCOMES = ["CONFIRMED", "POSSIBLE", "UNCLEAR", "FAILED", "INSUFFICIENT", "NONE_FOUND"] as const;
export type StockOutcome = (typeof STOCK_OUTCOMES)[number];

export const STOCK_LABELS: Record<StockOutcome, { group: StockGroup; text: string; tone: Tone }> = {
  CONFIRMED: { group: "Don't sell", text: "Matches a recall", tone: "critical" },
  POSSIBLE: { group: "Check first", text: "Possible recall, not confirmed", tone: "caution" },
  UNCLEAR: { group: "Check first", text: "No clear answer", tone: "caution" },
  FAILED: { group: "Not checked", text: "Check failed", tone: "neutral" },
  INSUFFICIENT: { group: "Not checked", text: "Needs a name, model or barcode", tone: "neutral" },
  NONE_FOUND: { group: "No recall found", text: "No match found", tone: "neutral" },
};

export const STOCK_GROUPS = ["Don't sell", "Check first", "Likely a different model", "Not checked", "No recall found"] as const;
export type StockGroup = (typeof STOCK_GROUPS)[number];
/** Where a product belongs once the official notice has been read. */
export const groupOf = (i: Pick<StockItemView, "outcome" | "official">): StockGroup | null =>
  i.outcome === null ? null : i.outcome === "POSSIBLE" && (i.official === "EXCLUDED" || i.official === "OTHER_MODELS") ? "Likely a different model" : STOCK_LABELS[i.outcome].group;

export type StockItemView = {
  id: string;
  title: string;
  detail: string;
  quantity: number | null;
  unitCost: number | null;
  unitPrice: number | null;
  outcome: StockOutcome | null;
  /** Set when a re-check gave a more serious answer than the check before. */
  worse: boolean;
  match: Pick<RecallMatch, "title" | "agency" | "recallDate" | "hazards" | "remedies" | "url" | "reasons" | "official"> | null;
  /** Every other notice returned. The right one is not always first. */
  others: Pick<RecallMatch, "title" | "recallDate" | "url">[];
  /** A possible match where no notice names the product's own brand. */
  otherBrand: boolean;
  /** A possible match whose notice lists the exact model number. */
  modelListed: boolean;
  /** What the agency's own notice says about this brand and model. */
  official: "LISTED" | "EXCLUDED" | "OTHER_MODELS" | null;
};
export type StockListView = {
  id: string;
  name: string;
  currency: string;
  status: "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED";
  createdAt: string;
  checkedAt: string | null;
  error: string | null;
  cleared: boolean;
  /** Pricemend calls another check would use. */
  calls: number;
  items: StockItemView[];
};

/** Quantity times cost, for the rows that have both. */
export function stockValue(items: Pick<StockItemView, "quantity" | "unitCost">[]) {
  const priced = items.filter((i) => i.quantity !== null && i.unitCost !== null);
  return { value: priced.reduce((sum, i) => sum + Math.round(i.quantity! * i.unitCost! * 100), 0) / 100, missing: items.length - priced.length };
}

// ---- Reading a pasted or uploaded table -------------------------------------

/** Comma, semicolon or tab separated text, with quoted fields. */
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.slice(0, clean.search(/\r|\n|$/));
  const separator = ["\t", ";", ","].map((s) => [s, firstLine.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) { rows.at(-1)!.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      rows.at(-1)!.push(cell);
      cell = "";
      rows.push([]);
    } else cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v !== ""));
}

type Column = keyof StockRow;
const HEADERS: Record<Column, RegExp> = {
  upc: /^(upc|ean|gtin|barcode|bar code|barcode number|upc ean|upc code)$/,
  brand: /^(brand|maker|manufacturer|brand name)$/,
  model: /^(model|model number|model no|mpn|part number)$/,
  lot: /^(lot|lot code|lot number|batch|batch code)$/,
  quantity: /^(qty|quantity|stock|units|in stock|on hand)$/,
  unitCost: /^(cost|unit cost|cost price|buy price|purchase price|paid|cost per unit)$/,
  unitPrice: /^(price|sell price|selling price|sale price|list price|unit price)$/,
  name: /^(name|product|product name|title|item|item name|description|listing title)$/,
};
export const COLUMN_NAMES: Record<Column, string> = { name: "Product name", brand: "Brand", model: "Model", upc: "Barcode", lot: "Lot code", quantity: "Quantity", unitCost: "Cost", unitPrice: "Selling price" };

export type ReadTable = { rows: StockRow[]; problems: string[]; notes: string[]; columns: Column[] };

/** Turns a table into rows, and says plainly what could not be used. */
export function readStock(text: string): ReadTable {
  const [header, ...body] = parseTable(text);
  const empty = { rows: [], notes: [], columns: [] as Column[] };
  if (!header) return { ...empty, problems: ["That file is empty."] };
  const names = header.map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
  const at = new Map<Column, number>();
  for (const column of Object.keys(HEADERS) as Column[]) {
    const index = names.findIndex((n) => HEADERS[column].test(n));
    if (index >= 0) at.set(column, index);
  }
  if (!at.has("name") && !at.has("model") && !at.has("upc")) {
    return { ...empty, problems: ["The first row needs column names, with at least one of: Product name, Model, Barcode."] };
  }

  const problems: string[] = [];
  const notes = new Set<string>();
  const rows: StockRow[] = [];
  body.forEach((cells, i) => {
    const line = `Row ${i + 2}`;
    const raw: Record<string, string> = {};
    for (const [column, index] of at) raw[column] = cells[index] ?? "";
    if (raw.upc && /e\+?\d+$/i.test(raw.upc)) {
      problems.push(`${line}: the barcode was shortened by the spreadsheet (${raw.upc}). Format that column as text and save again.`);
      return;
    }
    if (raw.upc) {
      raw.upc = raw.upc.replace(/[\s-]/g, "").replace(/\.0$/, "");
      // Spreadsheets drop the leading zero of a 12-digit barcode.
      if (/^\d{11}$/.test(raw.upc)) {
        raw.upc = `0${raw.upc}`;
        notes.add("Some barcodes had 11 digits. A leading zero was put back, because spreadsheets often remove it.");
      }
      if (/^(\d{8}|\d{12,14})$/.test(raw.upc) && !hasValidCheckDigit(raw.upc)) notes.add("Some barcodes have an unusual last digit. They'll still be checked, but look for typing mistakes.");
    }
    for (const column of ["unitCost", "unitPrice", "quantity"]) if (raw[column]) raw[column] = raw[column].replace(/[^0-9.,-]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
    const parsed = stockRowSchema.safeParse(raw);
    if (parsed.success) rows.push(parsed.data);
    else problems.push(`${line}: ${parsed.error.issues[0]?.message ?? "could not be read"}.`);
  });
  if (rows.length > MAX_ROWS) {
    problems.push(`Only the first ${MAX_ROWS} of ${rows.length} products can go in one list. Put the rest in another.`);
    rows.length = MAX_ROWS;
  }
  if (!body.length) problems.push("There are column names but no products under them.");
  return { rows, problems, notes: [...notes], columns: [...at.keys()] };
}

export const TEMPLATE = "Product name,Brand,Model,Barcode,Quantity,Cost,Selling price\r\n";
